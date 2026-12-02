import "server-only";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { getDb } from "@/shared/infrastructure/db/client";
import type { ReportDeps } from "../application/report-ports";
import { drizzleReportReader } from "../infrastructure/drizzle-report-reader";

/** Composition root for reports: the ledger and the documents behind it, read from Postgres. */
export function reportDeps(): ReportDeps {
  const db = getDb();
  return { reports: drizzleReportReader(db), statements: drizzleStatementReader(db) };
}
