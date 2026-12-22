import { and, asc, eq, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, productLines, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { customers, zones } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { deliveryNoteLines, deliveryNotes } from "@/modules/sales/infrastructure/notes.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { ReportReader } from "../application/report-ports";

/** Reports read across modules (domain model: read models may join), never write. */
export function drizzleReportReader(executor: DbExecutor): ReportReader {
  return {
    async salesTotals({ campaignId, technicianId }) {
      // A return takes the terms of the note it returns; a delivery, its own.
      const returnedLine = alias(deliveryNoteLines, "returned_line");
      const returnedNote = alias(deliveryNotes, "returned_note");
      const paymentTerms = sql<
        "cash" | "credit"
      >`coalesce(${returnedNote.paymentTerms}, ${deliveryNotes.paymentTerms})`;
      const rows = await executor
        .select({
          technicianId: deliveryNotes.technicianId,
          campaignId: deliveryNotes.campaignId,
          type: deliveryNotes.type,
          paymentTerms,
          isAgrochemical: productLines.isAgrochemical,
          amount: sql<string>`sum(${deliveryNoteLines.total})`,
        })
        .from(deliveryNoteLines)
        .innerJoin(deliveryNotes, eq(deliveryNotes.id, deliveryNoteLines.noteId))
        .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .innerJoin(productLines, eq(productLines.id, products.line))
        .leftJoin(returnedLine, eq(returnedLine.id, deliveryNoteLines.originalLineId))
        .leftJoin(returnedNote, eq(returnedNote.id, returnedLine.noteId))
        .where(
          and(
            eq(deliveryNotes.status, "confirmed"),
            inArray(deliveryNotes.type, ["delivery", "return"]),
            campaignId ? eq(deliveryNotes.campaignId, campaignId) : undefined,
            technicianId ? eq(deliveryNotes.technicianId, technicianId) : undefined,
          ),
        )
        .groupBy(
          deliveryNotes.technicianId,
          deliveryNotes.campaignId,
          deliveryNotes.type,
          paymentTerms,
          productLines.isAgrochemical,
        );
      // A sum of numeric(14, 2) keeps its 2 decimals: "1250.00".
      return rows.map((row) => ({ ...row, type: row.type === "return" ? "return" : "delivery" }));
    },

    async salesLines({ types, campaignId, technicianId, customerId, zoneId, productId, from, to }) {
      const originLine = alias(deliveryNoteLines, "origin_line");
      const originNote = alias(deliveryNotes, "origin_note");
      const rows = await executor
        .select({
          noteId: deliveryNotes.id,
          type: deliveryNotes.type,
          number: deliveryNotes.number,
          sheetNumber: deliveryNotes.sheetNumber,
          noteDate: deliveryNotes.noteDate,
          campaignId: deliveryNotes.campaignId,
          originCampaignId: originNote.campaignId,
          customerId: deliveryNotes.customerId,
          customerName: customers.name,
          technicianId: deliveryNotes.technicianId,
          presentationId: presentations.id,
          presentationCode: presentations.code,
          productName: products.name,
          line: productLines.name,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
          quantity: deliveryNoteLines.quantity,
          unitPrice: deliveryNoteLines.unitPrice,
          freeOfCharge: deliveryNoteLines.freeOfCharge,
          total: deliveryNoteLines.total,
        })
        .from(deliveryNoteLines)
        .innerJoin(deliveryNotes, eq(deliveryNotes.id, deliveryNoteLines.noteId))
        .innerJoin(customers, eq(customers.id, deliveryNotes.customerId))
        .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .innerJoin(productLines, eq(productLines.id, products.line))
        .leftJoin(originLine, eq(originLine.id, deliveryNoteLines.originalLineId))
        .leftJoin(originNote, eq(originNote.id, originLine.noteId))
        .where(
          and(
            eq(deliveryNotes.status, "confirmed"),
            inArray(deliveryNotes.type, [...types]),
            campaignId ? eq(deliveryNotes.campaignId, campaignId) : undefined,
            technicianId ? eq(deliveryNotes.technicianId, technicianId) : undefined,
            customerId ? eq(deliveryNotes.customerId, customerId) : undefined,
            zoneId ? eq(customers.zoneId, zoneId) : undefined,
            productId ? eq(products.id, productId) : undefined,
            from ? gte(deliveryNotes.noteDate, from) : undefined,
            to ? lte(deliveryNotes.noteDate, to) : undefined,
          ),
        )
        .orderBy(asc(deliveryNotes.noteDate), asc(deliveryNotes.number), asc(deliveryNoteLines.position));
      return rows;
    },

    async customers() {
      return executor
        .select({
          id: customers.id,
          code: customers.code,
          name: customers.name,
          zoneId: customers.zoneId,
          technicianId: customers.technicianId,
        })
        .from(customers);
    },

    async zones() {
      return executor.select({ id: zones.id, name: zones.name }).from(zones).orderBy(asc(zones.name));
    },

    async products() {
      return executor
        .select({ id: products.id, name: products.name })
        .from(products)
        .orderBy(asc(products.name));
    },

    async technicians() {
      return executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(
          or(
            eq(users.role, "sales_technician"),
            eq(users.sells, true),
            inArray(
              users.id,
              executor
                .selectDistinct({ id: deliveryNotes.technicianId })
                .from(deliveryNotes)
                .where(isNotNull(deliveryNotes.technicianId)),
            ),
          ),
        )
        .orderBy(asc(users.name));
    },
  };
}
