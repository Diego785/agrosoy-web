import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { paged, pageWindow, type Paged } from "@/shared/application/pagination";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import { normalizeForComparison, optionalText } from "@/shared/domain/text";
import { draftNote, noteLine, type DraftNote } from "../domain/delivery-note";
import type { NoteListItem, NoteLookups, NoteRepository, NoteStock, NoteView } from "./note-ports";
import { draftNoteSchema, noteSearchSchema } from "./note-schemas";

export type NoteDeps = { notes: NoteRepository; lookups: NoteLookups; stock: NoteStock; audit: AuditTrail };

export async function createDraftNote(deps: NoteDeps, actor: Actor, input: unknown): Promise<{ id: string }> {
  assertCan(actor, "notes.manage");
  const note = await validNote(deps, input);
  const created = await deps.notes.insertDraft(note, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "sales.create_draft",
    entityType: "delivery_note",
    entityId: created.id,
    payload: { customerId: note.customerId, lines: note.lines.length },
  });
  return created;
}

export async function updateDraftNote(
  deps: NoteDeps,
  actor: Actor,
  noteId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "notes.manage");
  const id = validateInput(z.uuid(), noteId);
  const note = await validNote(deps, input);
  await deps.notes.replaceDraft(id, note);
  await deps.audit.record({
    actorId: actor.id,
    action: "sales.update_draft",
    entityType: "delivery_note",
    entityId: id,
    payload: { customerId: note.customerId, lines: note.lines.length },
  });
}

export async function discardDraftNote(
  deps: Pick<NoteDeps, "notes" | "audit">,
  actor: Actor,
  noteId: unknown,
): Promise<void> {
  assertCan(actor, "notes.manage");
  const id = validateInput(z.uuid(), noteId);
  await deps.notes.deleteDraft(id);
  await deps.audit.record({
    actorId: actor.id,
    action: "sales.discard_draft",
    entityType: "delivery_note",
    entityId: id,
    payload: {},
  });
}

export async function getNote(
  deps: Pick<NoteDeps, "notes">,
  actor: Actor,
  noteId: unknown,
): Promise<NoteView> {
  assertCan(actor, "notes.view");
  const id = validateInput(z.uuid(), noteId);
  const note = await deps.notes.findById(id);
  if (!note) throw new DomainError("NOT_FOUND", { entity: "delivery_note", id });
  return note;
}

export async function listNotes(
  deps: Pick<NoteDeps, "notes">,
  actor: Actor,
  input: unknown,
): Promise<Paged<NoteListItem>> {
  assertCan(actor, "notes.view");
  const { text, status, customerId, from, to, page, pages } = validateInput(noteSearchSchema, input);
  const result = await deps.notes.list({
    text: normalizeForComparison(text),
    status,
    customerId,
    from,
    to,
    ...pageWindow({ page, pages }),
  });
  return paged({ page, pages }, result);
}

/**
 * Validates the form data and the facts it points at; the campaign comes from the date (D37). Where
 * the product comes from and each line's lot can wait for confirmation, but what is given must fit:
 * an active warehouse, a technician to take from, lots of the line's product (D54).
 */
async function validNote(deps: Pick<NoteDeps, "lookups" | "stock">, input: unknown): Promise<DraftNote> {
  const { lookups, stock } = deps;
  const data = validateInput(draftNoteSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const fail = (field: string, message: string) => (fieldErrors[field] = [message]);

  const customer = await lookups.customer(data.customerId);
  if (!customer?.isActive) fail("customerId", "Elige un cliente activo.");
  if (data.propertyId && !customer?.propertyIds.includes(data.propertyId)) {
    fail("propertyId", "La propiedad no es de este cliente.");
  }
  // The date's campaign unless an open one right before or after it was chosen (D37).
  const choices = await lookups.noteCampaigns(data.noteDate);
  const campaign = data.campaignId ? choices.find((choice) => choice.id === data.campaignId) : choices[0];
  if (choices.length === 0) fail("noteDate", "La fecha no cae en ninguna campaña.");
  else if (choices[0]?.status === "closed") fail("noteDate", "La campaña de esa fecha ya está cerrada.");
  else if (!campaign) fail("campaignId", "Elige la campaña de la fecha, la anterior o la siguiente.");
  if (data.technicianId && !(await lookups.isActiveTechnician(data.technicianId))) {
    fail("technicianId", "Elige un técnico de venta activo.");
  }
  if (data.handedOverById && !(await lookups.isActiveUser(data.handedOverById))) {
    fail("handedOverById", "Elige un usuario activo.");
  }
  const available = await lookups.activePresentations(data.lines.map((line) => line.presentationId));
  const lotsOf = await stock.lotPresentations(data.lines.flatMap((line) => line.lotId || []));
  data.lines.forEach((line, index) => {
    if (!available.has(line.presentationId))
      fail(`lines.${index}.presentationId`, "Ese producto ya no está disponible.");
    if (line.lotId && lotsOf.get(line.lotId) !== line.presentationId)
      fail(`lines.${index}.lotId`, "Ese lote no es de este producto.");
  });
  if (data.fromTechnician && !data.technicianId) {
    fail("technicianId", "Elige el técnico: el producto sale de lo que él retiró.");
  } else if (!data.fromTechnician && data.warehouseId && !(await stock.activeWarehouse(data.warehouseId))) {
    fail("warehouseId", "Elige un almacén activo.");
  }
  if (Object.keys(fieldErrors).length > 0 || !campaign)
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  return draftNote({
    noteDate: data.noteDate,
    customerId: data.customerId,
    propertyId: data.propertyId || null,
    campaignId: campaign.id,
    technicianId: data.technicianId || null,
    paymentTerms: data.paymentTerms,
    exchangeRate: data.rateAtPayment ? null : ExchangeRate.parse(data.exchangeRate),
    receiver: {
      name: data.receiverName,
      documentId: optionalText(data.receiverDocumentId) ?? null,
      relationship: optionalText(data.receiverRelationship) ?? null,
    },
    handedOverById: data.handedOverById || null,
    carrier: {
      name: optionalText(data.carrierName) ?? null,
      vehicle: optionalText(data.carrierVehicle) ?? null,
      documentId: optionalText(data.carrierDocumentId)?.toUpperCase() ?? null,
    },
    observations: optionalText(data.observations) ?? null,
    taxInvoiceNumber: optionalText(data.taxInvoiceNumber) ?? null,
    warehouseId: data.fromTechnician ? null : data.warehouseId || null,
    fromTechnician: data.fromTechnician,
    lines: data.lines.map((line) =>
      noteLine({
        presentationId: line.presentationId,
        quantity: Quantity.parse(line.quantity),
        unitPrice: line.unitPrice ? UnitPrice.parse(line.unitPrice) : UnitPrice.zero(),
        freeOfCharge: line.freeOfCharge || null,
        lotId: line.lotId || null,
      }),
    ),
  });
}
