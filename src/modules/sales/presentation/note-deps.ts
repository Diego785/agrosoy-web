import "server-only";
import { drizzlePaymentRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { drizzleDocumentCounter } from "@/shared/infrastructure/db/document-counters";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { NoteLifecycleDeps } from "../application/note-lifecycle";
import type { SignedCopyDeps } from "../application/note-signed-copy";
import type { NoteDeps } from "../application/note-use-cases";
import { drizzleNoteRepository } from "../infrastructure/drizzle-note-repository";
import { inventoryNoteStock } from "../infrastructure/inventory-note-stock";
import { noteLookups } from "../infrastructure/note-lookups";

/** Composition root of the module: the use cases' ports bound to Postgres. */
export function noteDeps(executor: DbExecutor): NoteDeps & NoteLifecycleDeps {
  return {
    notes: drizzleNoteRepository(executor),
    lookups: noteLookups(executor),
    numbering: drizzleDocumentCounter(executor, "delivery_note"),
    ledger: drizzleLedgerRepository(executor),
    payments: drizzlePaymentRepository(executor),
    receipts: drizzleDocumentCounter(executor, "receipt"),
    stock: inventoryNoteStock(executor),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}

/** The signed copy's photo (D67): the note it belongs to and the files table. */
export function signedCopyDeps(executor: DbExecutor): SignedCopyDeps {
  return {
    notes: drizzleNoteRepository(executor),
    files: drizzleFileStore(executor),
    audit: drizzleAuditTrail(executor),
  };
}
