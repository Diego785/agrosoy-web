import "server-only";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { CountDeps } from "../application/count-use-cases";
import type { InventorySettingsDeps } from "../application/inventory-settings";
import type { InventoryTaskDeps } from "../application/inventory-tasks";
import type { LotDeps } from "../application/lot-use-cases";
import type { MinimumDeps } from "../application/minimum-use-cases";
import type { StockQueryDeps } from "../application/stock-queries";
import type { PurchaseDeps } from "../application/purchase-use-cases";
import type { TransferDeps } from "../application/transfer-use-cases";
import type { WarehouseDeps } from "../application/warehouse-use-cases";
import type { WithdrawalDeps } from "../application/withdrawal-use-cases";
import { drizzleCountRepository } from "../infrastructure/drizzle-count-repository";
import { drizzleStockMinimumRepository } from "../infrastructure/drizzle-minimum-repository";
import { drizzleLotRepository, drizzleStockLedger } from "../infrastructure/drizzle-stock-ledger";
import { drizzleStockReader } from "../infrastructure/drizzle-stock-reader";
import {
  drizzlePurchaseRepository,
  drizzleSupplierRepository,
} from "../infrastructure/drizzle-purchase-repositories";
import { drizzleTransferRepository } from "../infrastructure/drizzle-transfer-repository";
import { drizzleWarehouseRepository } from "../infrastructure/drizzle-warehouse-repository";
import { drizzleWithdrawalRepository } from "../infrastructure/drizzle-withdrawal-repository";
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

export function stockQueryDeps(executor: DbExecutor): StockQueryDeps {
  return {
    reader: drizzleStockReader(executor),
    warehouses: drizzleWarehouseRepository(executor),
    today: todayInBolivia,
  };
}

export function lotDeps(executor: DbExecutor): LotDeps {
  return {
    lots: drizzleLotRepository(executor),
    reader: drizzleStockReader(executor),
    audit: drizzleAuditTrail(executor),
  };
}

export function inventorySettingsDeps(executor: DbExecutor): InventorySettingsDeps {
  return { settings: drizzleSettingsStore(executor), audit: drizzleAuditTrail(executor) };
}

export function countDeps(executor: DbExecutor): CountDeps {
  return {
    counts: drizzleCountRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    lots: drizzleLotRepository(executor),
    stock: drizzleStockLedger(executor),
    lookups: inventoryLookups(executor),
    audit: drizzleAuditTrail(executor),
  };
}

export function withdrawalDeps(executor: DbExecutor): WithdrawalDeps {
  return {
    withdrawals: drizzleWithdrawalRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    lots: drizzleLotRepository(executor),
    stock: drizzleStockLedger(executor),
    lookups: inventoryLookups(executor),
    audit: drizzleAuditTrail(executor),
    today: todayInBolivia,
  };
}

export function transferDeps(executor: DbExecutor): TransferDeps {
  return {
    transfers: drizzleTransferRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    lots: drizzleLotRepository(executor),
    stock: drizzleStockLedger(executor),
    audit: drizzleAuditTrail(executor),
    today: todayInBolivia,
  };
}

export function purchaseDeps(executor: DbExecutor): PurchaseDeps {
  return {
    suppliers: drizzleSupplierRepository(executor),
    purchases: drizzlePurchaseRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    lots: drizzleLotRepository(executor),
    stock: drizzleStockLedger(executor),
    lookups: inventoryLookups(executor),
    audit: drizzleAuditTrail(executor),
    today: todayInBolivia,
  };
}

export function minimumDeps(executor: DbExecutor): MinimumDeps {
  return {
    minimums: drizzleStockMinimumRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    lookups: inventoryLookups(executor),
    audit: drizzleAuditTrail(executor),
  };
}

export function inventoryTaskDeps(executor: DbExecutor): InventoryTaskDeps {
  return {
    transfers: drizzleTransferRepository(executor),
    withdrawals: drizzleWithdrawalRepository(executor),
    counts: drizzleCountRepository(executor),
    warehouses: drizzleWarehouseRepository(executor),
    reader: drizzleStockReader(executor),
    minimums: drizzleStockMinimumRepository(executor),
    today: todayInBolivia,
  };
}
