import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { campaigns } from "@/modules/campaigns/infrastructure/campaigns.table";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { customerProperties, customers } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { lots, warehouses } from "@/modules/inventory/infrastructure/inventory.tables";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { comparableText } from "@/shared/infrastructure/db/comparable-text";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { NoteRepository } from "../application/note-ports";
import { lineTotal, type DraftNote, type ImportedNote } from "../domain/delivery-note";
import { deliveryNoteLines, deliveryNotes, NOTE_NUMBER_KEY } from "./notes.tables";

const confirmer = alias(users, "confirmer");
const voider = alias(users, "voider");
const corrector = alias(users, "corrector");
const sourceNote = alias(deliveryNotes, "source_note");
const sourceLine = alias(deliveryNoteLines, "source_line");
const sourceCampaign = alias(campaigns, "source_campaign");
const followUpNote = alias(deliveryNotes, "follow_up_note");
const followUpLine = alias(deliveryNoteLines, "follow_up_line");

function uniqueNumber<T>(write: () => Promise<T>): Promise<T> {
  return write().catch((error: unknown) => {
    if (violatedUniqueConstraint(error) === NOTE_NUMBER_KEY) {
      throw new DomainError("DUPLICATE", { field: "paperNumber" });
    }
    throw error;
  });
}
const handedOverBy = alias(users, "handed_over_by");

export function drizzleNoteRepository(executor: DbExecutor): NoteRepository {
  async function insertLines(noteId: string, note: DraftNote) {
    await executor.insert(deliveryNoteLines).values(
      note.lines.map((line, position) => ({
        noteId,
        position,
        presentationId: line.presentationId,
        quantity: line.quantity.toDecimalString(),
        unitPrice: line.unitPrice.toDecimalString(),
        freeOfCharge: line.freeOfCharge,
        total: lineTotal(line).toDecimalString(),
        lotId: line.lotId,
      })),
    );
  }

  return {
    async insertDraft(note, createdBy) {
      const [row] = await executor
        .insert(deliveryNotes)
        .values({ ...headerRow(note), createdBy })
        .returning({ id: deliveryNotes.id });
      if (!row) throw new Error("Insert returned no note");
      await insertLines(row.id, note);
      return row;
    },

    async replaceDraft(id, note) {
      const updated = await executor
        .update(deliveryNotes)
        .set(headerRow(note))
        .where(and(eq(deliveryNotes.id, id), eq(deliveryNotes.status, "draft")))
        .returning({ id: deliveryNotes.id });
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "draft_note", id });
      await executor.delete(deliveryNoteLines).where(eq(deliveryNoteLines.noteId, id));
      await insertLines(id, note);
    },

    async deleteDraft(id) {
      const deleted = await executor
        .delete(deliveryNotes)
        .where(and(eq(deliveryNotes.id, id), eq(deliveryNotes.status, "draft")))
        .returning({ id: deliveryNotes.id });
      if (deleted.length === 0) throw new DomainError("NOT_FOUND", { entity: "draft_note", id });
    },

    async findById(id) {
      const [row] = await executor
        .select({
          note: deliveryNotes,
          // Both, so the note says which one it prints (D48, D59).
          customer: {
            id: customers.id,
            code: customers.code,
            name: customers.name,
            taxId: customers.taxId,
            identityCard: customers.identityCard,
          },
          propertyName: customerProperties.name,
          campaign: { id: campaigns.id, season: campaigns.season, year: campaigns.year },
          technicianName: users.name,
          confirmerName: confirmer.name,
          voiderName: voider.name,
          correctorName: corrector.name,
          handedOverBy: {
            id: handedOverBy.id,
            name: handedOverBy.name,
            position: handedOverBy.position,
            documentId: handedOverBy.documentId,
          },
          warehouseName: warehouses.name,
        })
        .from(deliveryNotes)
        .innerJoin(customers, eq(customers.id, deliveryNotes.customerId))
        .innerJoin(campaigns, eq(campaigns.id, deliveryNotes.campaignId))
        .leftJoin(customerProperties, eq(customerProperties.id, deliveryNotes.propertyId))
        .leftJoin(users, eq(users.id, deliveryNotes.technicianId))
        .leftJoin(confirmer, sql`${confirmer.id}::text = ${deliveryNotes.confirmedBy}`)
        .leftJoin(voider, sql`${voider.id}::text = ${deliveryNotes.voidedBy}`)
        .leftJoin(corrector, sql`${corrector.id}::text = ${deliveryNotes.correctedBy}`)
        .leftJoin(handedOverBy, eq(handedOverBy.id, deliveryNotes.handedOverById))
        .leftJoin(warehouses, eq(warehouses.id, deliveryNotes.warehouseId))
        .where(eq(deliveryNotes.id, id));
      if (!row) return undefined;

      const lines = await executor
        .select({
          id: deliveryNoteLines.id,
          presentationId: deliveryNoteLines.presentationId,
          productName: products.name,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
          quantity: deliveryNoteLines.quantity,
          unitPrice: deliveryNoteLines.unitPrice,
          freeOfCharge: deliveryNoteLines.freeOfCharge,
          total: deliveryNoteLines.total,
          sourceNoteId: sourceLine.noteId,
          lotId: lots.id,
          lotCode: lots.code,
          lotExpiresOn: lots.expiresOn,
        })
        .from(deliveryNoteLines)
        .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .leftJoin(sourceLine, eq(sourceLine.id, deliveryNoteLines.originalLineId))
        .leftJoin(lots, eq(lots.id, deliveryNoteLines.lotId))
        .where(eq(deliveryNoteLines.noteId, id))
        .orderBy(asc(deliveryNoteLines.position));

      const sources =
        row.note.type === "delivery"
          ? []
          : await executor
              .selectDistinct({
                id: sourceNote.id,
                type: sourceNote.type,
                number: sourceNote.number,
                sheetNumber: sourceNote.sheetNumber,
                imported: sourceNote.imported,
                noteDate: sourceNote.noteDate,
                campaign: { season: sourceCampaign.season, year: sourceCampaign.year },
              })
              .from(deliveryNoteLines)
              .innerJoin(sourceLine, eq(sourceLine.id, deliveryNoteLines.originalLineId))
              .innerJoin(sourceNote, eq(sourceNote.id, sourceLine.noteId))
              .innerJoin(sourceCampaign, eq(sourceCampaign.id, sourceNote.campaignId))
              .where(eq(deliveryNoteLines.noteId, id))
              .orderBy(asc(sourceNote.noteDate), asc(sourceNote.number), asc(sourceNote.id));

      const { note } = row;
      return {
        id: note.id,
        type: note.type,
        status: note.status,
        number: note.number,
        imported: note.imported ? { sheetNumber: note.sheetNumber } : null,
        sources,
        noteDate: note.noteDate,
        customer: row.customer,
        property:
          note.propertyId && row.propertyName ? { id: note.propertyId, name: row.propertyName } : null,
        campaign: row.campaign,
        technician:
          note.technicianId && row.technicianName
            ? { id: note.technicianId, name: row.technicianName }
            : null,
        paymentTerms: note.paymentTerms,
        exchangeRate: note.exchangeRate,
        receiver: {
          name: note.receiverName,
          documentId: note.receiverDocumentId,
          relationship: note.receiverRelationship,
        },
        handedOverBy: row.handedOverBy?.id ? row.handedOverBy : null,
        carrier: {
          name: note.carrierName,
          vehicle: note.carrierVehicle,
          documentId: note.carrierDocumentId,
        },
        observations: note.observations,
        taxInvoiceNumber: note.taxInvoiceNumber,
        warehouse:
          note.warehouseId && row.warehouseName ? { id: note.warehouseId, name: row.warehouseName } : null,
        fromTechnician: note.fromTechnician,
        lines: lines.map(({ lotId, lotCode, lotExpiresOn, ...line }) => ({
          ...line,
          lot: lotId && lotCode ? { id: lotId, code: lotCode, expiresOn: lotExpiresOn } : null,
        })),
        createdAt: note.createdAt,
        confirmed: note.confirmedAt ? { at: note.confirmedAt, byName: row.confirmerName } : null,
        voided:
          note.voidedAt && note.voidReason
            ? { at: note.voidedAt, byName: row.voiderName, reason: note.voidReason }
            : null,
        corrected:
          note.correctedAt && note.correctionReason
            ? { at: note.correctedAt, byName: row.correctorName, reason: note.correctionReason }
            : null,
      };
    },

    async correctLines(id, lines, reason, actorId) {
      const updated = await executor
        .update(deliveryNotes)
        .set({ correctedAt: new Date(), correctedBy: actorId, correctionReason: reason })
        .where(
          and(
            eq(deliveryNotes.id, id),
            eq(deliveryNotes.status, "confirmed"),
            isNotNull(deliveryNotes.importBatchId),
          ),
        )
        .returning({ id: deliveryNotes.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "delivery_note", id });
      for (const line of lines) {
        await executor
          .update(deliveryNoteLines)
          .set({
            quantity: line.quantity.toDecimalString(),
            unitPrice: line.unitPrice.toDecimalString(),
            total: line.total.toDecimalString(),
          })
          .where(and(eq(deliveryNoteLines.id, line.id), eq(deliveryNoteLines.noteId, id)));
      }
    },

    async markConfirmed(id, number, actorId) {
      const updated = await uniqueNumber(() =>
        executor
          .update(deliveryNotes)
          .set({ status: "confirmed", number, confirmedAt: new Date(), confirmedBy: actorId })
          .where(and(eq(deliveryNotes.id, id), eq(deliveryNotes.status, "draft")))
          .returning({ id: deliveryNotes.id }),
      );
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "delivery_note", id });
    },

    async markVoided(id, reason, actorId) {
      const updated = await executor
        .update(deliveryNotes)
        .set({ status: "voided", voidReason: reason, voidedAt: new Date(), voidedBy: actorId })
        .where(and(eq(deliveryNotes.id, id), eq(deliveryNotes.status, "confirmed")))
        .returning({ id: deliveryNotes.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "delivery_note", id });
    },

    async numberInUse(number) {
      const [row] = await executor
        .select({ id: deliveryNotes.id })
        .from(deliveryNotes)
        .where(eq(deliveryNotes.number, number));
      return row !== undefined;
    },

    async numberTaken(number) {
      const [row] = await executor
        .select({ id: deliveryNotes.id })
        .from(deliveryNotes)
        .where(and(eq(deliveryNotes.number, number), ne(deliveryNotes.status, "voided")));
      return row !== undefined;
    },

    async consignedLines(customerId, campaignId) {
      const settled = executor
        .select({
          originalLineId: followUpLine.originalLineId,
          quantity: sql<string>`sum(${followUpLine.quantity})`.as("settled_quantity"),
        })
        .from(followUpLine)
        .innerJoin(followUpNote, eq(followUpNote.id, followUpLine.noteId))
        .where(eq(followUpNote.status, "confirmed"))
        .groupBy(followUpLine.originalLineId)
        .as("settled");
      // Product reaches a campaign by delivery or by a transfer into it; either can come back (D25).
      const rows = await executor
        .select({
          id: deliveryNoteLines.id,
          presentationId: deliveryNoteLines.presentationId,
          quantity: deliveryNoteLines.quantity,
          unitPrice: deliveryNoteLines.unitPrice,
          freeOfCharge: deliveryNoteLines.freeOfCharge,
          lotId: deliveryNoteLines.lotId,
          settled: sql<string>`coalesce(${settled.quantity}, 0)::numeric(12,3)::text`,
          source: {
            id: deliveryNotes.id,
            type: deliveryNotes.type,
            number: deliveryNotes.number,
            sheetNumber: deliveryNotes.sheetNumber,
            imported: deliveryNotes.imported,
            noteDate: deliveryNotes.noteDate,
            propertyId: deliveryNotes.propertyId,
            technicianId: deliveryNotes.technicianId,
            paymentTerms: deliveryNotes.paymentTerms,
            exchangeRate: deliveryNotes.exchangeRate,
          },
          productName: products.name,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
        })
        .from(deliveryNoteLines)
        .innerJoin(deliveryNotes, eq(deliveryNotes.id, deliveryNoteLines.noteId))
        .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .leftJoin(settled, eq(settled.originalLineId, deliveryNoteLines.id))
        .where(
          and(
            eq(deliveryNotes.customerId, customerId),
            eq(deliveryNotes.campaignId, campaignId),
            eq(deliveryNotes.status, "confirmed"),
            inArray(deliveryNotes.type, ["delivery", "campaign_transfer"]),
          ),
        )
        .orderBy(
          asc(deliveryNotes.noteDate),
          asc(deliveryNotes.number),
          asc(deliveryNotes.id),
          asc(deliveryNoteLines.position),
        );
      return rows.map((row) => ({
        ...row,
        quantity: Quantity.parse(row.quantity),
        unitPrice: UnitPrice.parse(row.unitPrice),
        settled: Quantity.parse(row.settled),
      }));
    },

    async followUps(noteId) {
      const rows = await executor
        .selectDistinct({
          id: followUpNote.id,
          type: followUpNote.type,
          status: followUpNote.status,
          number: followUpNote.number,
          noteDate: followUpNote.noteDate,
          createdAt: followUpNote.createdAt,
        })
        .from(followUpLine)
        .innerJoin(followUpNote, eq(followUpNote.id, followUpLine.noteId))
        .innerJoin(sourceLine, eq(sourceLine.id, followUpLine.originalLineId))
        .where(eq(sourceLine.noteId, noteId))
        .orderBy(asc(followUpNote.noteDate), asc(followUpNote.createdAt));
      return rows.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        number: row.number,
        noteDate: row.noteDate,
      }));
    },

    async insertFollowUp(note, number, actorId) {
      const [row] = await uniqueNumber(() =>
        executor
          .insert(deliveryNotes)
          .values({
            status: "confirmed",
            type: note.type,
            number,
            noteDate: note.noteDate,
            customerId: note.customerId,
            propertyId: note.propertyId,
            campaignId: note.campaignId,
            technicianId: note.technicianId,
            paymentTerms: note.paymentTerms,
            exchangeRate: note.exchangeRate?.toDecimalString() ?? null,
            receiverName: note.receiver.name,
            receiverDocumentId: note.receiver.documentId,
            receiverRelationship: note.receiver.relationship,
            handedOverById: note.handedOverById,
            carrierName: note.carrier.name,
            carrierVehicle: note.carrier.vehicle,
            carrierDocumentId: note.carrier.documentId,
            observations: note.observations,
            warehouseId: note.warehouseId,
            fromTechnician: note.fromTechnician,
            createdBy: actorId,
            confirmedAt: new Date(),
            confirmedBy: actorId,
          })
          .returning({ id: deliveryNotes.id }),
      );
      if (!row) throw new Error("Insert returned no note");
      await executor.insert(deliveryNoteLines).values(
        note.lines.map((line, position) => ({
          noteId: row.id,
          position,
          presentationId: line.presentationId,
          quantity: line.quantity.toDecimalString(),
          unitPrice: line.unitPrice.toDecimalString(),
          freeOfCharge: line.freeOfCharge,
          total: line.total.toDecimalString(),
          originalLineId: line.originalLineId,
          lotId: line.lotId,
        })),
      );
      return row;
    },

    async insertImported(note: ImportedNote, actorId) {
      const [row] = await executor
        .insert(deliveryNotes)
        .values({
          status: "confirmed",
          type: "delivery",
          imported: true,
          importBatchId: note.importBatchId,
          sheetNumber: note.sheetNumber,
          noteDate: note.noteDate,
          customerId: note.customerId,
          campaignId: note.campaignId,
          technicianId: note.technicianId,
          paymentTerms: "credit",
          exchangeRate: note.exchangeRate?.toDecimalString() ?? null,
          receiverName: note.receiverName,
          observations: note.observations,
          createdBy: actorId,
          confirmedAt: new Date(),
          confirmedBy: actorId,
        })
        .returning({ id: deliveryNotes.id });
      if (!row) throw new Error("Insert returned no note");
      await executor.insert(deliveryNoteLines).values(
        note.lines.map((line, position) => ({
          noteId: row.id,
          position,
          presentationId: line.presentationId,
          quantity: line.quantity.toDecimalString(),
          unitPrice: line.unitPrice.toDecimalString(),
          total: line.total.toDecimalString(),
        })),
      );
      return row;
    },

    async importedFrom(batchId) {
      return executor
        .select({ id: deliveryNotes.id })
        .from(deliveryNotes)
        .where(and(eq(deliveryNotes.importBatchId, batchId), eq(deliveryNotes.status, "confirmed")));
    },

    async invoiceCandidates(customerId, campaignId) {
      const rows = await executor
        .select({
          id: deliveryNotes.id,
          number: sql<number | null>`coalesce(${deliveryNotes.number}, ${deliveryNotes.sheetNumber})`,
          imported: deliveryNotes.imported,
          noteDate: deliveryNotes.noteDate,
          total: sql<string>`coalesce(sum(${deliveryNoteLines.total}), 0)::numeric(14,2)::text`,
          taxInvoiceNumber: deliveryNotes.taxInvoiceNumber,
        })
        .from(deliveryNotes)
        .leftJoin(deliveryNoteLines, eq(deliveryNoteLines.noteId, deliveryNotes.id))
        .where(
          and(
            eq(deliveryNotes.customerId, customerId),
            eq(deliveryNotes.campaignId, campaignId),
            eq(deliveryNotes.type, "delivery"),
            eq(deliveryNotes.status, "confirmed"),
          ),
        )
        .groupBy(deliveryNotes.id)
        .orderBy(asc(deliveryNotes.noteDate), asc(deliveryNotes.createdAt));
      return rows;
    },

    async setTaxInvoiceNumber(ids, value) {
      if (ids.length === 0) return;
      await executor
        .update(deliveryNotes)
        .set({ taxInvoiceNumber: value })
        .where(
          and(
            inArray(deliveryNotes.id, [...ids]),
            eq(deliveryNotes.type, "delivery"),
            eq(deliveryNotes.status, "confirmed"),
          ),
        );
    },

    async list({ text, status, customerId, from, to, limit, offset }) {
      const matches: SQL[] = [];
      if (text && /^\d{1,9}$/.test(text)) {
        // A number is a note's (the system's or the sheet's), a customer's code or a product code;
        // "2" shouldn't bring every note of "Fulvin 40-22".
        const number = Number(text);
        matches.push(
          eq(deliveryNotes.number, number),
          eq(deliveryNotes.sheetNumber, number),
          eq(customers.code, number),
          exists(
            executor
              .select({ one: sql`1` })
              .from(deliveryNoteLines)
              .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
              .where(and(eq(deliveryNoteLines.noteId, deliveryNotes.id), eq(presentations.code, text))),
          ),
        );
      } else if (text) {
        const pattern = `%${escapeLike(text)}%`;
        matches.push(
          ilike(customers.comparisonName, pattern),
          ilike(comparableText(users.name), pattern),
          // A product of any of its lines.
          exists(
            executor
              .select({ one: sql`1` })
              .from(deliveryNoteLines)
              .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
              .innerJoin(products, eq(products.id, presentations.productId))
              .where(
                and(eq(deliveryNoteLines.noteId, deliveryNotes.id), ilike(products.comparisonName, pattern)),
              ),
          ),
        );
      }
      const where = and(
        matches.length > 0 ? or(...matches) : undefined,
        status === "all"
          ? undefined
          : status
            ? eq(deliveryNotes.status, status)
            : ne(deliveryNotes.status, "voided"),
        customerId ? eq(deliveryNotes.customerId, customerId) : undefined,
        from ? gte(deliveryNotes.noteDate, from) : undefined,
        to ? lte(deliveryNotes.noteDate, to) : undefined,
      );
      const totals = executor
        .select({
          noteId: deliveryNoteLines.noteId,
          total: sql<string>`sum(${deliveryNoteLines.total})`.as("total"),
        })
        .from(deliveryNoteLines)
        .groupBy(deliveryNoteLines.noteId)
        .as("totals");
      const [items, counted] = await Promise.all([
        executor
          .select({
            id: deliveryNotes.id,
            type: deliveryNotes.type,
            status: deliveryNotes.status,
            number: sql<number | null>`coalesce(${deliveryNotes.number}, ${deliveryNotes.sheetNumber})`,
            imported: deliveryNotes.imported,
            noteDate: deliveryNotes.noteDate,
            customerName: customers.name,
            technicianName: users.name,
            paymentTerms: deliveryNotes.paymentTerms,
            total: sql<string>`coalesce(${totals.total}, 0)::numeric(14,2)::text`,
          })
          .from(deliveryNotes)
          .innerJoin(customers, eq(customers.id, deliveryNotes.customerId))
          .leftJoin(users, eq(users.id, deliveryNotes.technicianId))
          .leftJoin(totals, eq(totals.noteId, deliveryNotes.id))
          .where(where)
          .orderBy(desc(deliveryNotes.noteDate), desc(deliveryNotes.createdAt))
          .limit(limit)
          .offset(offset),
        executor
          .select({ total: count() })
          .from(deliveryNotes)
          .innerJoin(customers, eq(customers.id, deliveryNotes.customerId))
          .leftJoin(users, eq(users.id, deliveryNotes.technicianId))
          .where(where),
      ]);
      return { items, total: counted[0]?.total ?? 0 };
    },
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function headerRow(note: DraftNote) {
  return {
    noteDate: note.noteDate,
    customerId: note.customerId,
    propertyId: note.propertyId,
    campaignId: note.campaignId,
    technicianId: note.technicianId,
    paymentTerms: note.paymentTerms,
    exchangeRate: note.exchangeRate?.toDecimalString() ?? null,
    receiverName: note.receiver.name,
    receiverDocumentId: note.receiver.documentId,
    receiverRelationship: note.receiver.relationship,
    handedOverById: note.handedOverById,
    carrierName: note.carrier.name,
    carrierVehicle: note.carrier.vehicle,
    carrierDocumentId: note.carrier.documentId,
    observations: note.observations,
    taxInvoiceNumber: note.taxInvoiceNumber,
    warehouseId: note.warehouseId,
    fromTechnician: note.fromTechnician,
  };
}
