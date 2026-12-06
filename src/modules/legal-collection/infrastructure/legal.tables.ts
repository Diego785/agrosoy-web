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
import { INSTALLMENT_KINDS } from "../domain/legal-case";

/** A customer's overdue debt in the hands of Agrosoil's legal department (D69). */
export const legalCases = pgTable(
  "legal_cases",
  {
    id: id(),
    customerId: uuid()
      .notNull()
      .references(() => customers.id),
    openedOn: date({ mode: "string" }).notNull(),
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

/** The overdue campaigns a case collects. */
export const legalCaseCampaigns = pgTable(
  "legal_case_campaigns",
  {
    caseId: uuid()
      .notNull()
      .references(() => legalCases.id, { onDelete: "cascade" }),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id),
  },
  (table) => [primaryKey({ columns: [table.caseId, table.campaignId] })],
);

/**
 * The interest a campaign earned before its case, charged at once (D69). Its months are also in
 * `late_interest_decisions` with the same charge, so late interest never proposes them again.
 */
export const legalPastInterest = pgTable(
  "legal_past_interest",
  {
    id: id(),
    caseId: uuid()
      .notNull()
      .references(() => legalCases.id),
    campaignId: uuid()
      .notNull()
      .references(() => campaigns.id),
    chargeId: uuid()
      .notNull()
      .references(() => charges.id),
    fromMonth: text().notNull(),
    toMonth: text().notNull(),
    months: integer().notNull(),
    /** What the rate gave, month by month. */
    computedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** What was charged: the same, or the figure of a ruling or an agreement. */
    chargedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    createdBy: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.caseId)],
);

/**
 * A payment agreement of a case (D69): the capital and the interest agreed, paid in installments.
 * The interest agreed is the interest owed that day plus the monthly interest charged ahead up to
 * the month of the last capital installment. While it stands, payments cover capital first and no
 * monthly interest runs. A case has at most one standing agreement; a cancelled one stays, with its
 * reason and the interest of the months it gave back.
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
    /** The interest the rate gives up to the month of the last capital installment. */
    projectedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** The month of the last capital installment, "2027-05": monthly interest runs again after it. */
    interestThrough: text().notNull(),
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
    /** The interest charged ahead for the months after the cancellation, taken off. */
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

/** Each month of interest an agreement charged ahead, on the capital its schedule had pending (D69). */
export const agreementInterestMonths = pgTable(
  "agreement_interest_months",
  {
    agreementId: uuid()
      .notNull()
      .references(() => paymentAgreements.id),
    month: text().notNull(),
    baseUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** What the rate gave. */
    computedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
    /** Its share of what was charged ahead: the same, unless the agreement set another figure. */
    chargedUsd: numeric({ precision: 14, scale: 2 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.agreementId, table.month] })],
);
