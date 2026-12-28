import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { campaigns } from "@/modules/campaigns/infrastructure/campaigns.table";
import { charges } from "@/modules/collections/infrastructure/collections.tables";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { createdAt, id, timestamps } from "@/shared/infrastructure/db/columns";
import { CASE_STAGES, INSTALLMENT_KINDS } from "../domain/legal-case";

/** A customer's overdue debt in the hands of Agrosoil's legal department (D74). */
export const legalCases = pgTable(
  "legal_cases",
  {
    id: id(),
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    openedOn: date({ mode: "string" }).notNull(),
    /** Percent a month its capital earns, counted by the day. */
    ratePercent: numeric({ precision: 4, scale: 2 }).notNull(),
    /** Bolivianos per dollar agreed for this debt, whatever its notes were written at. */
    exchangeRate: numeric({ precision: 10, scale: 4 }).notNull(),
    stage: text({ enum: CASE_STAGES }),
    /** The court's file number. */
    fileNumber: text(),
    /** The day of the memorial or the ruling. */
    filedOn: date({ mode: "string" }),
    lawyer: text(),
    notes: text(),
    /** Set when administration closes a case with nothing left to collect. */
    closedOn: date({ mode: "string" }),
    closeReason: text(),
    createdBy: text().notNull(),
    ...timestamps,
  },
  (table) => [index().on(table.customerId)],
);

/** The overdue campaigns a case collects, each with the days its interest runs. */
export const legalCaseCampaigns = pgTable(
  "legal_case_campaigns",
  {
    caseId: uuid()
      .notNull()
      .references(() => legalCases.id, { onDelete: "cascade" }),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id),
    /** The day interest starts, the day after the campaign fell due unless administration says otherwise. */
    interestFrom: date({ mode: "string" }).notNull(),
    /** The day administration closed the interest at, if it did; it can be a day still to come. */
    interestUntil: date({ mode: "string" }),
  },
  (table) => [primaryKey({ columns: [table.caseId, table.campaignId] })],
);

/**
 * Interest of a campaign that stopped running and became a figure (D74): charged when a payment came
 * in, when administration fixed it at a date, or when an agreement was signed. It is never worked out
 * again; interest runs on from `throughOn`. Voided here or through its charge, those days run again.
 */
export const legalInterest = pgTable(
  "legal_interest",
  {
    id: id(),
    caseId: uuid()
      .notNull()
      .references(() => legalCases.id),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id),
    /** Null when the days were waived. */
    chargeId: uuid().references(() => charges.id),
    fromOn: date({ mode: "string" }).notNull(),
    throughOn: date({ mode: "string" }).notNull(),
    days: integer().notNull(),
    /** What the rate gave. */
    computedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** What was charged: the same, or the figure of a ruling or an agreement. */
    chargedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    voidReason: text(),
    voidedBy: text(),
    createdBy: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.caseId),
    check("legal_interest_days_in_order", sql`${table.throughOn} > ${table.fromOn}`),
  ],
);

/**
 * A payment agreement of a case (D74): the capital and the interest agreed, paid in installments.
 * The interest agreed is the interest owed that day plus the interest charged ahead up to the last
 * capital installment. While it stands, payments cover capital first and no other interest runs until
 * that day. A case has at most one standing agreement; a cancelled one stays, with its reason and the
 * interest of the days it gave back.
 */
export const paymentAgreements = pgTable(
  "payment_agreements",
  {
    id: id(),
    caseId: uuid()
      .notNull()
      .references(() => legalCases.id),
    agreedOn: date({ mode: "string" }).notNull(),
    capitalUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    interestUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** The interest owed the day it was signed; the difference was charged or discounted. */
    interestOwedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** The interest the rate gives from the agreement to the last capital installment. */
    projectedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** The day of the last capital installment: interest runs again after it. */
    interestThrough: date({ mode: "string" }).notNull(),
    /** Why the interest agreed differs from the interest owed plus the interest charged ahead. */
    interestReason: text(),
    adjustmentChargeIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    notes: text(),
    status: text({ enum: ["active", "cancelled"] })
      .notNull()
      .default("active"),
    cancelledOn: date({ mode: "string" }),
    cancelReason: text(),
    cancelledBy: text(),
    /** The interest charged ahead for the days after the cancellation, taken off. */
    givenBackUsd: numeric({ precision: 14, scale: 2 }),
    givenBackChargeIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdBy: text().notNull(),
    ...timestamps,
  },
  (table) => [
    index().on(table.caseId),
    uniqueIndex("payment_agreements_one_active")
      .on(table.caseId)
      .where(sql`${table.status} = 'active'`),
    check(
      "payment_agreements_cancelled_have_reason",
      sql`${table.status} <> 'cancelled' or (${table.cancelReason} is not null and ${table.cancelledOn} is not null)`,
    ),
  ],
);

export const agreementInstallments = pgTable(
  "agreement_installments",
  {
    id: id(),
    agreementId: uuid()
      .notNull()
      .references(() => paymentAgreements.id),
    position: integer().notNull(),
    dueOn: date({ mode: "string" }).notNull(),
    kind: text({ enum: INSTALLMENT_KINDS }).notNull(),
    usdAmount: numeric({ precision: 14, scale: 2 }).notNull(),
  },
  (table) => [
    index().on(table.agreementId),
    check("agreement_installments_amount_positive", sql`${table.usdAmount} > 0`),
  ],
);

/** The days an agreement charged ahead in each campaign, on the capital its schedule had pending (D74). */
export const agreementInterestPeriods = pgTable(
  "agreement_interest_periods",
  {
    agreementId: uuid()
      .notNull()
      .references(() => paymentAgreements.id),
    position: integer().notNull(),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id),
    fromOn: date({ mode: "string" }).notNull(),
    throughOn: date({ mode: "string" }).notNull(),
    days: integer().notNull(),
    baseUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** What the rate gave. */
    computedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** Its share of what was charged ahead: the same, unless the agreement set another figure. */
    chargedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.agreementId, table.position] })],
);
