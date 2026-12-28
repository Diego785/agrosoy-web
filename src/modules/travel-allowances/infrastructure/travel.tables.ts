import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { id, timestamps } from "@/shared/infrastructure/db/columns";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_REPORT_STATUSES,
  PAYERS,
  VEHICLE_COST_CATEGORIES,
} from "../domain/expense-report";

export const VEHICLE_NAME_KEY = "vehicles_comparison_name_key";
export const EXPENSE_REPORT_WEEK_KEY = "expense_reports_one_per_week";

/** Agrosoil's vehicles: a plate or a name, and who is in charge (D30). */
export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    name: text().notNull(),
    comparisonName: text().notNull(),
    personInChargeId: uuid().references(() => users.id),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [uniqueIndex(VEHICLE_NAME_KEY).on(table.comparisonName), index().on(table.personInChargeId)],
);

/** A technician's monthly limit when it isn't the default Bs 4,800. */
export const travelMonthlyLimits = pgTable("travel_monthly_limits", {
  technicianId: uuid()
    .primaryKey()
    .references(() => users.id),
  amount: numeric({ precision: 12, scale: 2 }).notNull(),
  updatedBy: uuid()
    .notNull()
    .references(() => users.id),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** One per technician and week; the header carries the position and zone the form prints (D30). */
export const expenseReports = pgTable(
  "expense_reports",
  {
    id: id(),
    technicianId: uuid()
      .notNull()
      .references(() => users.id),
    /** Always a Monday. */
    weekStart: date({ mode: "string" }).notNull(),
    status: text({ enum: EXPENSE_REPORT_STATUSES }).notNull().default("draft"),
    position: text(),
    workZone: text(),
    /** Bolivianos the technician received in advance for the week. */
    cashAdvance: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    observations: text(),
    /** Why management sent it back; cleared when it is sent again. */
    returnReason: text(),
    submittedBy: uuid().references(() => users.id),
    submittedAt: timestamp({ withTimezone: true }),
    approvedBy: uuid().references(() => users.id),
    approvedAt: timestamp({ withTimezone: true }),
    paidBy: uuid().references(() => users.id),
    paidAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex(EXPENSE_REPORT_WEEK_KEY).on(table.technicianId, table.weekStart),
    index().on(table.status),
    check("expense_reports_week_starts_monday", sql`extract(isodow from ${table.weekStart}) = 1`),
    check("expense_reports_cash_advance_not_negative", sql`${table.cashAdvance} >= 0`),
    check(
      "expense_reports_states_have_who",
      sql`(${table.status} = 'draft' or ${table.submittedAt} is not null)
        and (${table.status} not in ('approved', 'paid') or ${table.approvedAt} is not null)
        and (${table.status} <> 'paid' or ${table.paidAt} is not null)`,
    ),
  ],
);

export const travelExpenses = pgTable(
  "travel_expenses",
  {
    id: id(),
    reportId: uuid()
      .notNull()
      .references(() => expenseReports.id, { onDelete: "cascade" }),
    expenseDate: date({ mode: "string" }).notNull(),
    category: text({ enum: EXPENSE_CATEGORIES }).notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    paidBy: text({ enum: PAYERS }).notNull().default("technician"),
    vehicleId: uuid().references(() => vehicles.id),
    /** Kilometers on the odometer when refueling. */
    odometer: integer(),
    /** The invoice or receipt number; it held the control code until 16 December (D68). */
    controlCode: text(),
    description: text(),
    /** Administration's last change to it (D68), shown on the report; the technician's own clears it. */
    correctedBy: uuid().references(() => users.id),
    correctedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index().on(table.reportId),
    index().on(table.vehicleId),
    index().on(table.expenseDate),
    check("travel_expenses_amount_positive", sql`${table.amount} > 0`),
    check(
      "travel_expenses_vehicle_costs_have_vehicle",
      sql`(${table.category} in ('vehicle_repairs', 'vehicle_accessories')) = (${table.vehicleId} is not null)`,
    ),
    check(
      "travel_expenses_company_pays_only_vehicles",
      sql`${table.paidBy} = 'technician' or ${table.category} in ('vehicle_repairs', 'vehicle_accessories')`,
    ),
  ],
);

/**
 * Maintenance and accessories Agrosoil pays outside any allowance report (D68, amended 17 December):
 * administration records them here instead of adding them to a technician's report.
 */
export const vehicleCosts = pgTable(
  "vehicle_costs",
  {
    id: id(),
    vehicleId: uuid()
      .notNull()
      .references(() => vehicles.id),
    costDate: date({ mode: "string" }).notNull(),
    category: text({ enum: VEHICLE_COST_CATEGORIES }).notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    controlCode: text(),
    description: text(),
    recordedBy: uuid()
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (table) => [
    index().on(table.vehicleId),
    index().on(table.costDate),
    check("vehicle_costs_amount_positive", sql`${table.amount} > 0`),
  ],
);
