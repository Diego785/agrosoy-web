import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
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
          line: products.line,
          amount: sql<string>`sum(${deliveryNoteLines.total})`,
        })
        .from(deliveryNoteLines)
        .innerJoin(deliveryNotes, eq(deliveryNotes.id, deliveryNoteLines.noteId))
        .innerJoin(presentations, eq(presentations.id, deliveryNoteLines.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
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
          products.line,
        );
      // A sum of numeric(14, 2) keeps its 2 decimals: "1250.00".
      return rows.map((row) => ({ ...row, type: row.type === "return" ? "return" : "delivery" }));
    },

    async technicians() {
      return executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(
          or(
            eq(users.role, "sales_technician"),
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
