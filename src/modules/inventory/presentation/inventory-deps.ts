import "server-only";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { WarehouseDeps } from "../application/warehouse-use-cases";
import { drizzleStockLedger } from "../infrastructure/drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "../infrastructure/drizzle-warehouse-repository";
import { inventoryLookups } from "../infrastructure/inventory-lookups";

/** Composition root of the module: the use cases' ports bound to Postgres. */
export function warehouseDeps(executor: DbExecutor): WarehouseDeps {
  return {
    warehouses: drizzleWarehouseRepository(executor),
    lookups: inventoryLookups(executor),
    stock: drizzleStockLedger(executor),
    audit: drizzleAuditTrail(executor),
  };
}
