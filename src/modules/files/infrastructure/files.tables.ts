import { customType, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { id } from "@/shared/infrastructure/db/columns";
import { FILE_KINDS } from "../domain/stored-file";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value.buffer, value.byteOffset, value.byteLength),
  fromDriver: (value) => new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
});

/**
 * Photos kept in the database, so the backups carry them and the server needs nothing new (D67).
 * Each belongs to a document by kind and id; the document's own page serves it to whoever may see
 * the document.
 */
export const storedFiles = pgTable(
  "stored_files",
  {
    id: id(),
    kind: text({ enum: FILE_KINDS }).notNull(),
    ownerId: uuid().notNull(),
    contentType: text().notNull(),
    byteSize: integer().notNull(),
    data: bytea().notNull(),
    uploadedBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("stored_files_one_per_document").on(table.kind, table.ownerId),
    index().on(table.uploadedBy),
  ],
);
