import "server-only";
import { drizzleStockReader } from "@/modules/inventory/infrastructure/drizzle-stock-reader";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { InventoryReportDeps } from "../application/inventory-report-ports";
import type { ReportDeps } from "../application/report-ports";
import { drizzleInventoryReportReader } from "../infrastructure/drizzle-inventory-report-reader";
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

/** Inventory and purchasing reports: week 4's stock queries and the documents behind them. */
export function inventoryReportDeps(): InventoryReportDeps {
  const db = getDb();
  return {
    stock: drizzleStockReader(db),
    inventory: drizzleInventoryReportReader(db),
    today: () => todayInBolivia(),
  };
}
