import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { zones } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { Warehouse, WarehouseRepository } from "../application/inventory-ports";
import { stockCounts, WAREHOUSE_NAME_KEY, warehouses } from "./inventory.tables";

function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  return write().catch((error: unknown) => {
    if (violatedUniqueConstraint(error) === WAREHOUSE_NAME_KEY) {
      throw new DomainError("DUPLICATE", { field: "name" });
    }
    throw error;
  });
}

const keeper = alias(users, "keeper");

export function drizzleWarehouseRepository(executor: DbExecutor): WarehouseRepository {
  const select = () =>
    executor
      .select({
        id: warehouses.id,
        name: warehouses.name,
        isActive: warehouses.isActive,
        zoneId: zones.id,
        zoneName: zones.name,
        zoneActive: zones.isActive,
        keeperId: keeper.id,
        keeperName: keeper.name,
        // Deactivated users are banned (identity module).
        keeperActive: sql<boolean>`not coalesce(${keeper.banned}, false)`,
      })
      .from(warehouses)
      .leftJoin(zones, eq(zones.id, warehouses.zoneId))
      .leftJoin(keeper, eq(keeper.id, warehouses.keeperId));
  type Row = Awaited<ReturnType<typeof select>>[number];
  const view = (row: Row): Warehouse => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    zone: row.zoneId ? { id: row.zoneId, name: row.zoneName ?? "", isActive: row.zoneActive ?? false } : null,
    keeper: row.keeperId
      ? { id: row.keeperId, name: row.keeperName ?? "", isActive: row.keeperActive }
      : null,
  });

  return {
    async insert(warehouse) {
      const [row] = await uniqueName(() =>
        executor.insert(warehouses).values(warehouse).returning({ id: warehouses.id }),
      );
      if (!row) throw new Error("Insert returned no warehouse");
      return row;
    },

    async update(id, warehouse) {
      const updated = await uniqueName(() =>
        executor
          .update(warehouses)
          .set(warehouse)
          .where(eq(warehouses.id, id))
          .returning({ id: warehouses.id }),
      );
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "warehouse", id });
    },

    async setActive(id, active) {
      const updated = await executor
        .update(warehouses)
        .set({ isActive: active })
        .where(eq(warehouses.id, id))
        .returning({ id: warehouses.id });
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "warehouse", id });
    },

    async findById(id) {
      const [row] = await select().where(eq(warehouses.id, id));
      return row ? view(row) : undefined;
    },

    async list() {
      const rows = await select().orderBy(desc(warehouses.isActive), asc(warehouses.comparisonName));
      return rows.map(view);
    },

    async openingDate(id) {
      const [row] = await executor
        .select({ countDate: stockCounts.countDate })
        .from(stockCounts)
        .where(
          and(
            eq(stockCounts.warehouseId, id),
            eq(stockCounts.isOpening, true),
            eq(stockCounts.status, "approved"),
          ),
        );
      return row?.countDate ?? null;
    },
  };
}
