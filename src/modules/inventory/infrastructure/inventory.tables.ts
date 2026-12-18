import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  timestamp,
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
import { COUNT_STATUSES } from "../domain/count";
import { PURCHASE_STATUSES, PURCHASE_TERMS } from "../domain/purchase";
import { STOCK_MOVEMENT_KINDS, STOCK_SOURCE_TYPES } from "../domain/stock";
import { TRANSFER_STATUSES } from "../domain/transfer";
import { WITHDRAWAL_DIRECTIONS, WITHDRAWAL_STATUSES } from "../domain/withdrawal";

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
    /** Insertion order, so movements written together keep their order in the kardex. */
    seq: bigint({ mode: "number" }).notNull().generatedAlwaysAsIdentity(),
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

export const ACTIVE_COUNT_KEY = "stock_counts_one_active_per_warehouse";

/** A physical count of a warehouse (proposal, section 7); approving it adjusts the stock (D51). */
export const stockCounts = pgTable(
  "stock_counts",
  {
    id: id(),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    countDate: date({ mode: "string" }).notNull(),
    status: text({ enum: COUNT_STATUSES }).notNull().default("open"),
    /** The warehouse's first approved count: its differences are opening stock. */
    isOpening: boolean().notNull().default(false),
    /** Why administration approved or cancelled it. */
    reason: text(),
    openedBy: text().notNull(),
    submittedBy: text(),
    submittedAt: timestamp({ withTimezone: true }),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    // One count at a time per warehouse, until it is approved or cancelled.
    uniqueIndex(ACTIVE_COUNT_KEY)
      .on(table.warehouseId)
      .where(sql`${table.status} in ('open', 'submitted')`),
    check(
      "stock_counts_decided_have_reason",
      sql`${table.status} not in ('approved', 'cancelled') or ${table.reason} is not null`,
    ),
  ],
);

/**
 * The products a partial count covers (D53, amended 17 December). A count without any covers the
 * whole warehouse, and a warehouse's first count always does.
 */
export const stockCountProducts = pgTable(
  "stock_count_products",
  {
    countId: uuid()
      .notNull()
      .references(() => stockCounts.id, { onDelete: "cascade" }),
    presentationId: uuid()
      .notNull()
      .references(() => presentations.id),
  },
  (table) => [primaryKey({ columns: [table.countId, table.presentationId] })],
);

/** A lot in a count: what the keeper found, and what the system held when they finished. */
export const stockCountLines = pgTable(
  "stock_count_lines",
  {
    id: id(),
    countId: uuid()
      .notNull()
      .references(() => stockCounts.id, { onDelete: "cascade" }),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    /** Null for a lot the system held that the keeper didn't count. */
    countedQuantity: numeric({ precision: 12, scale: 3 }),
    systemQuantity: numeric({ precision: 12, scale: 3 }),
    enteredBy: text(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("stock_count_lines_count_lot_key").on(table.countId, table.lotId),
    check("stock_count_lines_counted_not_negative", sql`${table.countedQuantity} >= 0`),
  ],
);

/** Product a technician takes out without a note, or brings back unsold (D44). */
export const withdrawals = pgTable(
  "withdrawals",
  {
    id: id(),
    direction: text({ enum: WITHDRAWAL_DIRECTIONS }).notNull(),
    status: text({ enum: WITHDRAWAL_STATUSES }).notNull().default("recorded"),
    withdrawalDate: date({ mode: "string" }).notNull(),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    technicianId: uuid()
      .notNull()
      .references(() => users.id),
    observations: text(),
    recordedBy: text().notNull(),
    confirmedBy: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    voidedBy: text(),
    voidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index().on(table.status),
    check(
      "withdrawals_voided_have_reason",
      sql`${table.status} <> 'voided' or ${table.voidReason} is not null`,
    ),
  ],
);

export const withdrawalLines = pgTable(
  "withdrawal_lines",
  {
    id: id(),
    withdrawalId: uuid()
      .notNull()
      .references(() => withdrawals.id, { onDelete: "cascade" }),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
  },
  (table) => [
    index().on(table.withdrawalId),
    check("withdrawal_lines_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

/** Product shipped from one warehouse to another, in transit until it is received (proposal, section 7). */
export const warehouseTransfers = pgTable(
  "warehouse_transfers",
  {
    id: id(),
    status: text({ enum: TRANSFER_STATUSES }).notNull().default("in_transit"),
    fromWarehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    toWarehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    shippedOn: date({ mode: "string" }).notNull(),
    receivedOn: date({ mode: "string" }),
    observations: text(),
    /** What the destination said about what didn't arrive. */
    receiptNote: text(),
    shippedBy: text().notNull(),
    receivedBy: text(),
    receivedAt: timestamp({ withTimezone: true }),
    voidReason: text(),
    voidedBy: text(),
    voidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index().on(table.status),
    check("warehouse_transfers_two_warehouses", sql`${table.fromWarehouseId} <> ${table.toWarehouseId}`),
    check(
      "warehouse_transfers_voided_have_reason",
      sql`${table.status} <> 'voided' or ${table.voidReason} is not null`,
    ),
  ],
);

export const warehouseTransferLines = pgTable(
  "warehouse_transfer_lines",
  {
    id: id(),
    transferId: uuid()
      .notNull()
      .references(() => warehouseTransfers.id, { onDelete: "cascade" }),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
    /** What arrived; null until it is received. */
    receivedQuantity: numeric({ precision: 12, scale: 3 }),
  },
  (table) => [
    index().on(table.transferId),
    check("warehouse_transfer_lines_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "warehouse_transfer_lines_received_range",
      sql`${table.receivedQuantity} is null or (${table.receivedQuantity} >= 0 and ${table.receivedQuantity} <= ${table.quantity})`,
    ),
  ],
);

export const SUPPLIER_NAME_KEY = "suppliers_comparison_name_key";

/** Who Agrosoil buys from (M9). */
export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    name: text().notNull(),
    comparisonName: text().notNull(),
    taxId: text(),
    phone: text(),
    contact: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [uniqueIndex(SUPPLIER_NAME_KEY).on(table.comparisonName)],
);

/** A purchase received into a warehouse (M9, D57). Accounts payable are out of scope. */
export const purchases = pgTable(
  "purchases",
  {
    id: id(),
    status: text({ enum: PURCHASE_STATUSES }).notNull().default("confirmed"),
    purchaseDate: date({ mode: "string" }).notNull(),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    terms: text({ enum: PURCHASE_TERMS }).notNull(),
    exchangeRate: numeric({ precision: 10, scale: 4 }).notNull(),
    invoiceNumber: text(),
    observations: text(),
    /** US dollars: the lines' quantities times their prices. */
    total: numeric({ precision: 14, scale: 2 }).notNull(),
    createdBy: text().notNull(),
    voidReason: text(),
    voidedBy: text(),
    voidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index().on(table.supplierId),
    index().on(table.purchaseDate),
    check(
      "purchases_voided_have_reason",
      sql`${table.status} <> 'voided' or ${table.voidReason} is not null`,
    ),
  ],
);

export const purchaseLines = pgTable(
  "purchase_lines",
  {
    id: id(),
    purchaseId: uuid()
      .notNull()
      .references(() => purchases.id, { onDelete: "cascade" }),
    lotId: uuid()
      .notNull()
      .references(() => lots.id),
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
    /** US dollars per sale unit. */
    unitPrice: numeric({ precision: 14, scale: 2 }).notNull(),
    total: numeric({ precision: 14, scale: 2 }).notNull(),
  },
  (table) => [
    index().on(table.purchaseId),
    index().on(table.lotId),
    check("purchase_lines_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

/** The least a warehouse should hold of a presentation, where administration wants an alert (D58). */
export const stockMinimums = pgTable(
  "stock_minimums",
  {
    warehouseId: uuid()
      .notNull()
      .references(() => warehouses.id),
    presentationId: uuid()
      .notNull()
      .references(() => presentations.id),
    /** In the presentation's sale unit, as stock is (D52). */
    quantity: numeric({ precision: 12, scale: 3 }).notNull(),
    updatedBy: text().notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.warehouseId, table.presentationId] }),
    check("stock_minimums_quantity_positive", sql`${table.quantity} > 0`),
  ],
);
