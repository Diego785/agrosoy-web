import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { ExpenseReceiptDeps } from "../application/expense-receipt";
import type { ExpenseReportDeps } from "../application/expense-report-use-cases";
import type { MonthlyLimitDeps } from "../application/monthly-limits";
import type { VehicleDeps } from "../application/vehicle-use-cases";
import { drizzleExpenseReportRepository } from "../infrastructure/drizzle-expense-report-repository";
import { drizzleMonthlyLimitStore, drizzleTravelLookups } from "../infrastructure/drizzle-travel-lookups";
import { drizzleVehicleRepository } from "../infrastructure/drizzle-vehicle-repository";

/** Composition roots for travel allowances (D68), on a transaction or the shared connection. */
export function expenseReportDeps(executor: DbExecutor): ExpenseReportDeps {
  return {
    reports: drizzleExpenseReportRepository(executor),
    vehicles: drizzleVehicleRepository(executor),
    lookups: drizzleTravelLookups(executor),
    limits: drizzleMonthlyLimitStore(executor),
    files: drizzleFileStore(executor),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}

export function expenseReceiptDeps(executor: DbExecutor): ExpenseReceiptDeps {
  return {
    reports: drizzleExpenseReportRepository(executor),
    files: drizzleFileStore(executor),
    audit: drizzleAuditTrail(executor),
  };
}

export function vehicleDeps(executor: DbExecutor): VehicleDeps {
  return {
    vehicles: drizzleVehicleRepository(executor),
    lookups: drizzleTravelLookups(executor),
    audit: drizzleAuditTrail(executor),
  };
}

export function monthlyLimitDeps(executor: DbExecutor): MonthlyLimitDeps {
  return {
    limits: drizzleMonthlyLimitStore(executor),
    reports: drizzleExpenseReportRepository(executor),
    lookups: drizzleTravelLookups(executor),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}
