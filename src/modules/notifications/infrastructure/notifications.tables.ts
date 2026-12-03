import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { id, timestamps } from "@/shared/infrastructure/db/columns";
import { EMAIL_KINDS, EMAIL_STATUSES } from "../domain/daily-email";

/** A day whose daily emails all went out; later checks that day skip it (D66). */
export const dailyEmailRuns = pgTable("daily_email_runs", {
  runDate: date({ mode: "string" }).primaryKey(),
  finishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every email the app sent or tried to send. A daily one is written before it is sent, so a restart
 * or a second server never sends the same person's email twice in a day (D66).
 */
export const sentEmails = pgTable(
  "sent_emails",
  {
    id: id(),
    kind: text({ enum: EMAIL_KINDS }).notNull(),
    /** The business day of a daily email; null for a test. */
    runDate: date({ mode: "string" }),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    toAddress: text().notNull(),
    subject: text(),
    status: text({ enum: EMAIL_STATUSES }).notNull().default("sending"),
    error: text(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("sent_emails_one_daily_per_user")
      .on(table.runDate, table.userId)
      .where(sql`${table.kind} = 'daily'`),
    index().on(table.createdAt),
    check("sent_emails_daily_have_date", sql`${table.kind} <> 'daily' or ${table.runDate} is not null`),
  ],
);
