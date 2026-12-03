import "server-only";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { ReportDeps } from "../application/report-ports";
import { drizzleReportReader } from "../infrastructure/drizzle-report-reader";

/** Composition root for reports: the ledger and the documents behind it, aged at today in Bolivia. */
export function reportDeps(): ReportDeps {
  const db = getDb();
  return {
    reports: drizzleReportReader(db),
    statements: drizzleStatementReader(db),
    today: () => todayInBolivia(),
  };
}
