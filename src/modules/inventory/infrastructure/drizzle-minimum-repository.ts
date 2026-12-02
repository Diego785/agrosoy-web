import { and, asc, eq, sql } from "drizzle-orm";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { StockMinimumRepository } from "../application/inventory-ports";
import { lots, stockMinimums, warehouseStock, warehouses } from "./inventory.tables";

export function drizzleStockMinimumRepository(executor: DbExecutor): StockMinimumRepository {
  return {
    async set(warehouseId, presentationId, minimum, actorId) {
      if (!minimum) {
        await executor
          .delete(stockMinimums)
          .where(
            and(eq(stockMinimums.warehouseId, warehouseId), eq(stockMinimums.presentationId, presentationId)),
          );
        return;
      }
      const quantity = minimum.toDecimalString();
      await executor
        .insert(stockMinimums)
        .values({ warehouseId, presentationId, quantity, updatedBy: actorId })
        .onConflictDoUpdate({
          target: [stockMinimums.warehouseId, stockMinimums.presentationId],
          set: { quantity, updatedBy: actorId, updatedAt: new Date() },
        });
    },

    list({ warehouseId }) {
      return executor
        .select({
          warehouse: { id: warehouses.id, name: warehouses.name, keeperId: warehouses.keeperId },
          presentation: {
            id: presentations.id,
            code: presentations.code,
            productName: products.name,
            content: presentations.content,
            unit: presentations.unit,
            saleUnit: presentations.saleUnit,
          },
          minimum: stockMinimums.quantity,
          // Every lot of the presentation in the warehouse, S/L included.
          held: sql<string>`coalesce((
            select sum(${warehouseStock.quantity})
            from ${warehouseStock}
            inner join ${lots} on ${lots.id} = ${warehouseStock.lotId}
            where ${warehouseStock.warehouseId} = ${stockMinimums.warehouseId}
              and ${lots.presentationId} = ${stockMinimums.presentationId}
          ), 0)::numeric(12, 3)::text`,
        })
        .from(stockMinimums)
        .innerJoin(warehouses, eq(warehouses.id, stockMinimums.warehouseId))
        .innerJoin(presentations, eq(presentations.id, stockMinimums.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(warehouseId ? eq(stockMinimums.warehouseId, warehouseId) : undefined)
        .orderBy(asc(warehouses.comparisonName), asc(products.comparisonName), asc(presentations.content));
    },
  };
}
