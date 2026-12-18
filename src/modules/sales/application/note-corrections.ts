import { z } from "zod";
import type { PaymentRepository } from "@/modules/collections/application/collection-ports";
import { postToLedger, reverseInLedger } from "@/modules/receivables/application/ledger-service";
import type { LedgerRepository } from "@/modules/receivables/application/ledger-ports";
import { posting } from "@/modules/receivables/domain/ledger";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import type { CorrectedLine, NoteLookups, NoteRepository, NoteStock, NoteView } from "./note-ports";
import { noteReference } from "./note-lifecycle";
import { correctNoteSchema } from "./note-schemas";
import { correctedStock } from "./note-stock";

export type NoteCorrectionDeps = {
  notes: NoteRepository;
  lookups: Pick<NoteLookups, "noteCampaigns">;
  ledger: LedgerRepository;
  /** The payments applied to the note keep it in its campaign. */
  payments: Pick<PaymentRepository, "settling">;
  stock: NoteStock;
  audit: AuditTrail;
};

/**
 * Administration corrects a confirmed delivery instead of voiding it and typing it again (D69).
 * One brought in from a sheet is corrected by whoever imports (D60).
 */
export function canCorrectNote(actor: Actor, note: Pick<NoteView, "type" | "status" | "imported">): boolean {
  return (
    note.type === "delivery" &&
    note.status === "confirmed" &&
    can(actor, note.imported ? "imports.manage" : "notes.void")
  );
}

/**
 * Corrects a confirmed delivery's quantities and prices, and its campaign, with a reason (D60, D69).
 * It keeps its number, date and customer. The ledger stays append-only (D6): the old entry is
 * reversed and the new total posted, both on the note's own date, so balances and interest read as if
 * it had been right from the start. A note that took stock gives back and takes again what changed
 * in each lot, on the same date. Refused while a return or transfer took from it, and the campaign
 * stays while payments are applied to the note.
 */
export async function correctNote(
  deps: NoteCorrectionDeps,
  actor: Actor,
  noteId: unknown,
  input: unknown,
): Promise<void> {
  // Either one lets the form open; the note's own kind decides below.
  if (!can(actor, "notes.void")) assertCan(actor, "imports.manage");
  const id = validateInput(z.uuid(), noteId);
  const data = validateInput(correctNoteSchema, input);
  const note = await deps.notes.findById(id);
  if (!note) throw new DomainError("NOT_FOUND", { entity: "delivery_note", id });
  if (note.type !== "delivery" || note.status !== "confirmed") {
    throw new DomainError("INVALID_STATE", { status: note.status });
  }
  assertCan(actor, note.imported ? "imports.manage" : "notes.void");
  // A return or transfer already took these lines at their price; it would no longer match.
  if ((await deps.notes.followUps(id)).some((followUp) => followUp.status === "confirmed")) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { reason: ["Tiene devoluciones o traspasos confirmados; anúlalos primero."] },
    });
  }

  const fieldErrors: Record<string, string[]> = {};
  const campaignId = await correctedCampaign(deps, note, data.campaignId || note.campaign.id, fieldErrors);
  const changes: (CorrectedLine & {
    productName: string;
    before: { quantity: string; unitPrice: string };
  })[] = [];
  data.lines.forEach((requested, index) => {
    const line = note.lines.find((candidate) => candidate.id === requested.lineId);
    if (!line) throw new DomainError("NOT_FOUND", { entity: "delivery_note_line", id: requested.lineId });
    const quantity = Quantity.parse(requested.quantity);
    const unitPrice = UnitPrice.parse(requested.unitPrice);
    if (!quantity.isPositive())
      fieldErrors[`lines.${index}.quantity`] = ["La cantidad debe ser mayor que 0."];
    if (!line.freeOfCharge && !unitPrice.isPositive())
      fieldErrors[`lines.${index}.unitPrice`] = ["Escribe el precio."];
    const same =
      quantity.compare(Quantity.parse(line.quantity)) === 0 &&
      unitPrice.equals(UnitPrice.parse(line.unitPrice));
    if (same) return;
    changes.push({
      id: line.id,
      quantity,
      unitPrice,
      total: line.freeOfCharge ? Money.zero() : quantity.times(unitPrice),
      productName: line.productName,
      before: { quantity: line.quantity, unitPrice: line.unitPrice },
    });
  });
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  const movesCampaign = campaignId !== note.campaign.id;
  if (changes.length === 0 && !movesCampaign) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { root: ["No cambiaste ningún precio, cantidad ni la campaña."] },
    });
  }

  // Checked before anything is written: a lot without the difference stops the whole correction.
  const stock = note.imported
    ? null
    : await correctedStock(deps.stock, note, new Map(changes.map((change) => [change.id, change.quantity])));

  const before = Money.sum(note.lines.map((line) => Money.parse(line.total)));
  const changed = new Map(changes.map((change) => [change.id, change.total]));
  // Lines not corrected keep the total they came with: a sheet's own (D60).
  const after = Money.sum(note.lines.map((line) => changed.get(line.id) ?? Money.parse(line.total)));
  await deps.notes.correct(id, { lines: changes, campaignId }, data.reason, actor.id);
  const source = { type: "delivery_note" as const, id };
  await reverseInLedger(deps.ledger, source, note.noteDate, actor.id);
  if (after.isPositive()) {
    await postToLedger(
      deps.ledger,
      [
        posting({
          customerId: note.customer.id,
          campaignId,
          date: note.noteDate,
          kind: "delivery",
          amount: after,
          source,
        }),
      ],
      actor.id,
    );
  }
  if (stock) {
    await deps.stock.reverse(source, note.noteDate, actor.id, stock.lotIds);
    await deps.stock.post(stock.postings, actor.id);
  }
  await deps.audit.record({
    actorId: actor.id,
    action: note.imported ? "sales.correct_imported_note" : "sales.correct_note",
    entityType: "delivery_note",
    entityId: id,
    payload: {
      name: `${noteReference(note)} de ${note.customer.name}`,
      sheetNumber: note.imported?.sheetNumber ?? null,
      customer: note.customer.name,
      reason: data.reason,
      totalBefore: before.toDecimalString(),
      totalAfter: after.toDecimalString(),
      ...(movesCampaign && { campaignBefore: note.campaign.id, campaignAfter: campaignId }),
      lines: changes.map((change) => ({
        product: change.productName,
        quantityBefore: change.before.quantity,
        quantityAfter: change.quantity.toDecimalString(),
        unitPriceBefore: change.before.unitPrice,
        unitPriceAfter: change.unitPrice.toDecimalString(),
      })),
    },
  });
}

/**
 * The campaign the corrected note goes in: the one it has, or another its date can take (the date's
 * own, or the open one right before or after it, D37). A note from a sheet keeps its sheet's, and
 * one with payments applied to it keeps theirs: they were credited in that campaign (D20).
 */
async function correctedCampaign(
  deps: Pick<NoteCorrectionDeps, "lookups" | "payments">,
  note: NoteView,
  requested: string,
  fieldErrors: Record<string, string[]>,
): Promise<string> {
  if (requested === note.campaign.id) return requested;
  const fail = (message: string) => {
    fieldErrors.campaignId = [message];
    return note.campaign.id;
  };
  if (note.imported) return fail("Una boleta de planilla se queda en la campaña de su planilla.");
  const choices = await deps.lookups.noteCampaigns(note.noteDate);
  if (!choices.some((choice) => choice.id === requested && choice.status === "open")) {
    return fail("Elige la campaña de la fecha, la anterior o la siguiente, si está abierta.");
  }
  if ((await deps.payments.settling(note.id)).length > 0) {
    return fail("Tiene pagos aplicados a esta boleta: para cambiar la campaña, anúlala y vuelve a crearla.");
  }
  return requested;
}
