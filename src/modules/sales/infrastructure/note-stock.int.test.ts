import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { draftInput, noteDeps, seedNoteFixtures, type NoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { setInventoryStart } from "@/modules/inventory/application/inventory-settings";
import { postStock } from "@/modules/inventory/application/stock-service";
import { technicianHoldings } from "@/modules/inventory/application/stock-queries";
import { createWarehouse } from "@/modules/inventory/application/warehouse-use-cases";
import { lotRecord, stockPosting, type StockLocation } from "@/modules/inventory/domain/stock";
import {
  drizzleLotRepository,
  drizzleStockLedger,
} from "@/modules/inventory/infrastructure/drizzle-stock-ledger";
import { drizzleStockReader } from "@/modules/inventory/infrastructure/drizzle-stock-reader";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { inventoryLookups } from "@/modules/inventory/infrastructure/inventory-lookups";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { followUpOptions, registerReturn } from "../application/note-follow-ups";
import { correctNote } from "../application/note-corrections";
import { confirmNote, voidNote } from "../application/note-lifecycle";
import { createDraftNote, getNote } from "../application/note-use-cases";

const admin = actorWithRole("admin");
const technician = actorWithRole("sales_technician");
const ledger = () => drizzleStockLedger(testDb);

async function startInventory(startsOn: string) {
  await setInventoryStart(
    { settings: drizzleSettingsStore(testDb), audit: drizzleAuditTrail(testDb) },
    admin,
    { startsOn },
  );
}

/**
 * Inventory running since 1 October, and Cuatro Cañadas holding 300 L of Fulvin in lot F-22 and
 * 10 samples of 4-energy whose lot nobody knows.
 */
async function stocked() {
  const ids = await seedNoteFixtures();
  const { id: warehouseId } = await createWarehouse(
    {
      warehouses: drizzleWarehouseRepository(testDb),
      lookups: inventoryLookups(testDb),
      stock: ledger(),
      audit: drizzleAuditTrail(testDb),
    },
    admin,
    { name: "Cuatro Cañadas" },
  );
  const lots = drizzleLotRepository(testDb);
  const fulvinLot = (
    await lots.findOrCreate(lotRecord({ presentationId: ids.fulvin, code: "F-22" }), admin.id)
  ).id;
  const energyLot = (await lots.findOrCreate(lotRecord({ presentationId: ids.energy }), admin.id)).id;
  await postStock(
    ledger(),
    [opening({ warehouseId }, fulvinLot, "300"), opening({ warehouseId }, energyLot, "10")],
    admin.id,
  );
  await startInventory("2026-10-01");
  return { ids, warehouseId, fulvinLot, energyLot };
}

function opening(location: StockLocation, lotId: string, quantity: string) {
  return stockPosting({
    location,
    lotId,
    date: "2026-09-30",
    kind: "opening",
    quantity: Quantity.parse(quantity),
    direction: "in",
    source: { type: "stock_count", id: crypto.randomUUID() },
  });
}

const held = async (location: StockLocation, lotId: string) =>
  (await ledger().quantityAt(location, lotId)).toDecimalString();

/** Roberto's usual note (200 L of Fulvin and two samples), from a warehouse with lots. */
function stockedNote(
  ids: NoteFixtures,
  stock: { fulvinLot: string; energyLot: string },
  overrides: object = {},
) {
  const base = draftInput(ids);
  return {
    ...base,
    lines: [
      { ...base.lines[0]!, lotId: stock.fulvinLot },
      { ...base.lines[1]!, lotId: stock.energyLot },
    ],
    ...overrides,
  };
}

async function confirmed(input: object) {
  const { id } = await createDraftNote(noteDeps(), technician, input);
  await confirmNote(noteDeps(), technician, id, { paperNumber: "" });
  return id;
}

describe("notes take stock (D54)", () => {
  it("takes each line's lot from the note's warehouse, free lines too, and a void gives it back", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    const noteId = await confirmed(stockedNote(ids, { fulvinLot, energyLot }, { warehouseId }));
    expect(await held({ warehouseId }, fulvinLot)).toBe("100.000");
    expect(await held({ warehouseId }, energyLot)).toBe("8.000");
    expect(await getNote(noteDeps(), admin, noteId)).toMatchObject({
      warehouse: { id: warehouseId, name: "Cuatro Cañadas" },
      lines: [{ lot: { code: "F-22" } }, { lot: { code: "S/L" } }],
    });

    await voidNote(noteDeps("2026-10-28"), admin, noteId, { reason: "Se registró dos veces" });
    expect(await held({ warehouseId }, fulvinLot)).toBe("300.000");
    expect(await held({ warehouseId }, energyLot)).toBe("10.000");
  });

  it("won't confirm without a warehouse and lots, nor with more than the lot has", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    const { id: bare } = await createDraftNote(noteDeps(), technician, draftInput(ids));
    await expect(confirmNote(noteDeps(), technician, bare, { paperNumber: "" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: {
        fieldErrors: {
          root: ["Antes de confirmar, elige el almacén y el lote de cada producto: edita el borrador."],
        },
      },
    });

    const tooMuch = stockedNote(ids, { fulvinLot, energyLot }, { warehouseId });
    tooMuch.lines[0] = { ...tooMuch.lines[0]!, quantity: "400" };
    const { id } = await createDraftNote(noteDeps(), technician, tooMuch);
    await expect(confirmNote(noteDeps(), technician, id, { paperNumber: "" })).rejects.toMatchObject({
      details: {
        fieldErrors: {
          root: ["No alcanza Fulvin 40-22 lote F-22: hay 300 en el almacén y la boleta lleva 400."],
        },
      },
    });
    expect((await getNote(noteDeps(), admin, id)).status).toBe("draft");
    expect(await held({ warehouseId }, fulvinLot)).toBe("300.000");
  });

  it("refuses a lot of another product on the draft", async () => {
    const { ids, warehouseId, energyLot } = await stocked();
    await expect(
      createDraftNote(
        noteDeps(),
        technician,
        stockedNote(ids, { fulvinLot: energyLot, energyLot }, { warehouseId }),
      ),
    ).rejects.toMatchObject({
      details: { fieldErrors: { "lines.0.lotId": ["Ese lote no es de este producto."] } },
    });
  });

  it("moves nothing for a note dated before inventory starts", async () => {
    const { ids, warehouseId, fulvinLot } = await stocked();
    await startInventory("2026-11-01");
    await confirmed(draftInput(ids, { noteDate: "2026-10-26" }));
    expect(await held({ warehouseId }, fulvinLot)).toBe("300.000");
  });

  it("takes from what the note's technician took out with a withdrawal (D44)", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    const { id: favioId } = await drizzleUserDirectory(testDb).create(
      newUserAccount({ name: "Favio Añez", username: "favio", role: "sales_technician" }),
      "temporary-password",
    );
    const withdrawal = { type: "withdrawal" as const, id: crypto.randomUUID() };
    const take = (location: StockLocation, lotId: string, quantity: string, direction: "in" | "out") =>
      stockPosting({
        location,
        lotId,
        date: "2026-10-20",
        kind: "withdrawal",
        quantity: Quantity.parse(quantity),
        direction,
        source: withdrawal,
      });
    await postStock(
      ledger(),
      [
        take({ warehouseId }, fulvinLot, "250", "out"),
        take({ technicianId: favioId }, fulvinLot, "250", "in"),
        take({ warehouseId }, energyLot, "2", "out"),
        take({ technicianId: favioId }, energyLot, "2", "in"),
      ],
      admin.id,
    );
    await confirmed(
      stockedNote(ids, { fulvinLot, energyLot }, { fromTechnician: true, technicianId: favioId }),
    );
    expect(await held({ technicianId: favioId }, fulvinLot)).toBe("50.000");
    expect(await held({ technicianId: favioId }, energyLot)).toBe("0.000");
    expect(await held({ warehouseId }, fulvinLot)).toBe("50.000");

    // Favio's page: what he still holds since the withdrawal, and the note that covered the rest.
    const view = await technicianHoldings({ reader: drizzleStockReader(testDb) }, admin, favioId);
    expect(view.technician.name).toBe("Favio Añez");
    expect(view.holdings.map((row) => [row.lot.code, row.quantity, row.since])).toEqual([
      ["F-22", "50.000", "2026-10-20"],
    ]);
    const covered = view.movements.filter((movement) => movement.note);
    expect(
      covered.map((movement) => [movement.note!.customerName, movement.lot.code, movement.quantity]),
    ).toEqual(
      expect.arrayContaining([
        ["Roberto Mamani", "F-22", "-200.000"],
        ["Roberto Mamani", "S/L", "-2.000"],
      ]),
    );
    expect(covered.every((movement) => movement.note!.number !== null)).toBe(true);
  });

  it("brings a return back into the warehouse it names, in the lot it left with or S/L", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    const noteId = await confirmed(stockedNote(ids, { fulvinLot, energyLot }, { warehouseId }));
    // A paper note from before inventory took no lot; what comes back of it goes under S/L.
    await startInventory("2026-10-27");
    await confirmed(draftInput(ids, { noteDate: "2026-10-20" }));
    const note = await getNote(noteDeps(), admin, noteId);
    const target = { customerId: ids.customerId, campaignId: note.campaign.id };
    const lines = await followUpOptions(noteDeps(), admin, target);
    const withLot = lines.find((line) => line.source.id === noteId && line.lotId === fulvinLot)!;
    const withoutLot = lines.find((line) => line.source.id !== noteId && line.presentationId === ids.fulvin)!;
    const input = {
      ...target,
      noteDate: "2026-11-02",
      receiverName: "Juan Mamani",
      paperNumber: "",
      lines: [
        { originalLineId: withLot.id, quantity: "50" },
        { originalLineId: withoutLot.id, quantity: "20" },
      ],
    };
    await expect(registerReturn(noteDeps(), technician, input)).rejects.toMatchObject({
      details: { fieldErrors: { warehouseId: ["Elige a qué almacén vuelve el producto."] } },
    });
    await registerReturn(noteDeps(), technician, { ...input, warehouseId });
    expect(await held({ warehouseId }, fulvinLot)).toBe("150.000");
    const unknown = (
      await drizzleLotRepository(testDb).findOrCreate(lotRecord({ presentationId: ids.fulvin }), admin.id)
    ).id;
    expect(await held({ warehouseId }, unknown)).toBe("20.000");
  });
});

describe("correcting a confirmed delivery (D69)", () => {
  it("gives back or takes the difference in the lot, on the note's date, and a void still gives it all back", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    const noteId = await confirmed(stockedNote(ids, { fulvinLot, energyLot }, { warehouseId }));
    const [fulvin, energy] = (await getNote(noteDeps(), admin, noteId)).lines;
    const correction = (quantity: string, unitPrice = "11") => ({
      reason: "El técnico anotó mal los litros",
      lines: [
        { lineId: fulvin!.id, quantity, unitPrice },
        { lineId: energy!.id, quantity: "2", unitPrice: "0" },
      ],
    });

    await correctNote(noteDeps(), admin, noteId, correction("250", "10.5"));
    expect(await held({ warehouseId }, fulvinLot)).toBe("50.000");
    expect(await held({ warehouseId }, energyLot)).toBe("8.000");
    const note = await getNote(noteDeps(), admin, noteId);
    expect(note.lines.map((line) => [line.quantity, line.total])).toEqual([
      ["250.000", "2625.00"],
      ["2.000", "0.00"],
    ]);
    expect(note.corrected).toMatchObject({ reason: "El técnico anotó mal los litros" });
    // The lot gives back what the note took and takes the corrected quantity, on the note's date.
    const kardex = await drizzleStockReader(testDb).kardex(warehouseId, ids.fulvin);
    expect(
      kardex
        .filter((movement) => movement.source.type === "delivery_note")
        .map((movement) => [movement.date, movement.quantity, movement.isCorrection]),
    ).toEqual([
      ["2026-10-26", "-200.000", false],
      ["2026-10-26", "200.000", true],
      ["2026-10-26", "-250.000", false],
    ]);

    await expect(correctNote(noteDeps(), admin, noteId, correction("400"))).rejects.toMatchObject({
      details: {
        fieldErrors: {
          root: ["No alcanza Fulvin 40-22 lote F-22: hay 50 en el almacén y la corrección lleva 150 más."],
        },
      },
    });
    await correctNote(noteDeps(), admin, noteId, correction("100"));
    expect(await held({ warehouseId }, fulvinLot)).toBe("200.000");

    await voidNote(noteDeps("2026-11-05"), admin, noteId, { reason: "Se registró dos veces" });
    expect(await held({ warehouseId }, fulvinLot)).toBe("300.000");
    expect(await held({ warehouseId }, energyLot)).toBe("10.000");
  });

  it("moves no stock for a note dated before inventory starts, and only administration corrects", async () => {
    const { ids, warehouseId, fulvinLot, energyLot } = await stocked();
    await startInventory("2026-11-01");
    const noteId = await confirmed(stockedNote(ids, { fulvinLot, energyLot }, { warehouseId }));
    const [fulvin] = (await getNote(noteDeps(), admin, noteId)).lines;
    const input = {
      reason: "Eran 250 litros",
      lines: [{ lineId: fulvin!.id, quantity: "250", unitPrice: "11" }],
    };
    await expect(correctNote(noteDeps(), technician, noteId, input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await correctNote(noteDeps(), admin, noteId, input);
    expect(await held({ warehouseId }, fulvinLot)).toBe("300.000");
    expect((await getNote(noteDeps(), admin, noteId)).lines[0]!.total).toBe("2750.00");
  });
});
