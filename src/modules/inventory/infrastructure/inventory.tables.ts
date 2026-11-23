import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { presentations } from "@/modules/catalog/infrastructure/catalog.tables";
import { zones } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { createdAt, id, timestamps } from "@/shared/infrastructure/db/columns";
import { STOCK_MOVEMENT_KINDS, STOCK_SOURCE_TYPES } from "../domain/stock";

export const WAREHOUSE_NAME_KEY = "warehouses_comparison_name_key";
export const LOT_CODE_KEY = "lots_presentation_code_key";
/** The checks that keep stock from going below zero (D7); their names identify the failure. */
export const WAREHOUSE_STOCK_CHECK = "warehouse_stock_never_negative";
export const TECHNICIAN_STOCK_CHECK = "technician_stock_never_negative";

/** Places that hold stock, configured by administration (M8, D50). */
export const warehouses = pgTable(
  "warehouses",
  {
    id: id(),
    name: text().notNull(),
    comparisonName: text().notNull(),
    zoneId: uuid().references(() => zones.id),
    /** Answers for the stock, receives transfers and confirms withdrawals (D44). */
    keeperId: uuid().references(() => users.id),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [uniqueIndex(WAREHOUSE_NAME_KEY).on(table.comparisonName)],
);

/** A presentation's lot, with its expiry when known; "S/L" holds stock whose lot nobody knows (D51). */
export const lots = pgTable(
  "lots",
  {
    id: id(),
    presentationId: uuid()
      .notNull()
      .references(() => presentations.id),
    code: text().notNull(),
    comparisonCode: text().notNull(),
    expiresOn: date({ mode: "string" }),
    createdBy: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex(LOT_CODE_KEY).on(table.presentationId, table.comparisonCode)],
);

/**
 * The kardex (M8): every change to stock, at a warehouse or with a technician (D44), from a document.
 * A trigger in the migration rejects UPDATE and DELETE; voids append reversing movements (D6).
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    movementDate: date({ mode: "string" }).notNull(),
    kind: text({ enum: STOCK_MOVEMENT_KINDS }).notNull(),
    warehouseId: uuid().references(() => warehouses.id),
    technicianId: uuid().references(() => users.id),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    /** Units of the presentation; positive brings stock in, negative takes it out. */
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
    sourceType: text({ enum: STOCK_SOURCE_TYPES }).notNull(),
    sourceId: uuid().notNull(),
    /** A movement is reversed at most once. */
    reversesMovementId: uuid()
      .unique()
      .references((): AnyPgColumn => stockMovements.id),
    createdBy: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.warehouseId, table.lotId),
    index().on(table.technicianId, table.lotId),
    index().on(table.sourceType, table.sourceId),
    check("stock_movements_quantity_not_zero", sql`${table.quantity} <> 0`),
    check(
      "stock_movements_one_location",
      sql`(${table.warehouseId} is null) <> (${table.technicianId} is null)`,
    ),
  ],
);

/** What each warehouse holds of each lot, moved with every movement in the same transaction (D7). */
export const warehouseStock = pgTable(
  "warehouse_stock",
  {
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.warehouseId, table.lotId] }),
    check(WAREHOUSE_STOCK_CHECK, sql`${table.quantity} >= 0`),
  ],
);

/** What each technician holds after a withdrawal, until notes cover it or it goes back (D44). */
export const technicianStock = pgTable(
  "technician_stock",
  {
    technicianId: uuid()
      .notNull()
      .references(() => users.id),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.technicianId, table.lotId] }),
    check(TECHNICIAN_STOCK_CHECK, sql`${table.quantity} >= 0`),
  ],
);
