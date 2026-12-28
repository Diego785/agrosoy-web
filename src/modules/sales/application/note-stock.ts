import {
  movesStock,
  stockPosting,
  type StockLocation,
  type StockPosting,
} from "@/modules/inventory/domain/stock";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import type { NoteStock, NoteView } from "./note-ports";

/** "12,5" from "12.500": quantities as the messages next to the form say them. */
function quantityText(quantity: Quantity): string {
  return quantity
    .toDecimalString()
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

const fail = (message: string): never => {
  throw new DomainError("VALIDATION_FAILED", { fieldErrors: { root: [message] } });
};

/**
 * What confirming a delivery takes from stock (D54): each line's lot, free lines too, from the
 * note's warehouse or from what its technician took out (D44). Nothing before "Inventario desde"
 * (D51), nor for notes brought from a spreadsheet. A lot without enough is caught here with its
 * figures; the database check still stops two notes taking the same last units (D7).
 */
export async function deliveryStock(stock: NoteStock, note: NoteView): Promise<StockPosting[]> {
  if (note.type !== "delivery" || note.imported || !movesStock(note.noteDate, await stock.startsOn()))
    return [];

  const location: StockLocation | null = note.fromTechnician
    ? note.technician
      ? { technicianId: note.technician.id }
      : null
    : note.warehouse
      ? { warehouseId: note.warehouse.id }
      : null;
  const missing = [
    !location && (note.fromTechnician ? "el técnico" : "el almacén"),
    note.lines.some((line) => !line.lot) && "el lote de cada producto",
  ].filter(Boolean);
  if (!location || missing.length > 0) {
    return fail(`Antes de confirmar, elige ${missing.join(" y ")}: edita el borrador.`);
  }
  if (location.warehouseId && !(await stock.activeWarehouse(location.warehouseId))) {
    fail("El almacén de esta boleta está desactivado: elige otro en el borrador.");
  }

  const needed = new Map<string, { quantity: Quantity; label: string }>();
  for (const line of note.lines) {
    const lot = line.lot!;
    const current = needed.get(lot.id);
    needed.set(lot.id, {
      quantity: (current?.quantity ?? Quantity.zero()).add(Quantity.parse(line.quantity)),
      label: `${line.productName} lote ${lot.code}`,
    });
  }
  for (const [lotId, { quantity, label }] of needed) {
    const available = await stock.available(location, lotId);
    if (available.compare(quantity) < 0) {
      const where = location.warehouseId ? "en el almacén" : "en manos del técnico";
      fail(
        `No alcanza ${label}: hay ${quantityText(available)} ${where} y la boleta lleva ${quantityText(quantity)}.`,
      );
    }
  }

  return note.lines.map((line) =>
    stockPosting({
      location,
      lotId: line.lot!.id,
      date: note.noteDate,
      kind: "delivery",
      quantity: Quantity.parse(line.quantity),
      direction: "out",
      source: { type: "delivery_note", id: note.id },
    }),
  );
}

/** What a correction does to stock: the lots whose quantity changes, and what they take now. */
export type StockCorrection = { lotIds: string[]; postings: StockPosting[] };

/**
 * What correcting a delivery's quantities does to its stock (D69). Only a note that took stock moves
 * any: each lot whose quantity changes gives back what the note took of it and takes the corrected
 * quantity, from the same place and dated the note's own date, so the kardex reads as if it had been
 * right from the start. Taking more needs the lot to hold the difference there. Null when nothing
 * moves.
 */
export async function correctedStock(
  stock: NoteStock,
  note: NoteView,
  quantities: ReadonlyMap<string, Quantity>,
): Promise<StockCorrection | null> {
  const source = { type: "delivery_note" as const, id: note.id };
  const movements = await stock.movements(source);
  const reversed = new Set(movements.flatMap((movement) => movement.reversesMovementId ?? []));
  const held = movements.filter(
    (movement) => movement.reversesMovementId === null && !reversed.has(movement.id),
  );
  const location = held[0]?.location;
  if (!location) return null;

  const quantityOf = (line: NoteView["lines"][number]) =>
    quantities.get(line.id) ?? Quantity.parse(line.quantity);
  const totals = new Map<string, { before: Quantity; after: Quantity; label: string }>();
  for (const line of note.lines) {
    if (!line.lot) continue;
    const current = totals.get(line.lot.id);
    totals.set(line.lot.id, {
      before: (current?.before ?? Quantity.zero()).add(Quantity.parse(line.quantity)),
      after: (current?.after ?? Quantity.zero()).add(quantityOf(line)),
      label: `${line.productName} lote ${line.lot.code}`,
    });
  }
  const changed = [...totals].filter(([, total]) => total.after.compare(total.before) !== 0);
  if (changed.length === 0) return null;

  for (const [lotId, { before, after, label }] of changed) {
    if (after.compare(before) <= 0) continue;
    const more = after.subtract(before);
    const available = await stock.available(location, lotId);
    if (available.compare(more) < 0) {
      const where = location.warehouseId ? "en el almacén" : "en manos del técnico";
      fail(
        `No alcanza ${label}: hay ${quantityText(available)} ${where} y la corrección lleva ${quantityText(more)} más.`,
      );
    }
  }

  const lotIds = changed.map(([lotId]) => lotId);
  return {
    lotIds,
    postings: note.lines
      .filter((line) => line.lot && lotIds.includes(line.lot.id))
      .map((line) =>
        stockPosting({
          location,
          lotId: line.lot!.id,
          date: note.noteDate,
          kind: "delivery",
          quantity: quantityOf(line),
          direction: "out",
          source,
        }),
      ),
  };
}
