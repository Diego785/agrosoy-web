import { and, asc, count, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { CountRepository, CountView } from "../application/inventory-ports";
import { lots, stockCountLines, stockCountProducts, stockCounts, warehouses } from "./inventory.tables";

export function drizzleCountRepository(executor: DbExecutor): CountRepository {
  const header = () =>
    executor
      .select({
        id: stockCounts.id,
        warehouse: { id: warehouses.id, name: warehouses.name, keeperId: warehouses.keeperId },
        countDate: stockCounts.countDate,
        status: stockCounts.status,
        // Approval stores it; until then a count is the opening one while its warehouse has none
        // approved, so the page can say so before anyone approves it (administration, 16 December).
        isOpening: sql<boolean>`(${stockCounts.isOpening} or (${stockCounts.status} in ('open', 'submitted') and not exists (select 1 from stock_counts approved where approved.warehouse_id = ${stockCounts.warehouseId} and approved.status = 'approved')))`,
        reason: stockCounts.reason,
        openedByName: users.name,
        submittedAt: stockCounts.submittedAt,
        approvedAt: sql<Date | null>`case when ${stockCounts.status} = 'approved' then ${stockCounts.decidedAt} end`,
      })
      .from(stockCounts)
      .innerJoin(warehouses, eq(warehouses.id, stockCounts.warehouseId))
      .leftJoin(users, sql`${users.id}::text = ${stockCounts.openedBy}`);

  return {
    async insert({ warehouseId, countDate, presentationIds }, openedBy) {
      const [row] = await executor
        .insert(stockCounts)
        .values({ warehouseId, countDate, openedBy })
        .returning({ id: stockCounts.id });
      if (!row) throw new Error("Insert returned no count");
      if (presentationIds.length > 0) {
        await executor
          .insert(stockCountProducts)
          .values(presentationIds.map((presentationId) => ({ countId: row.id, presentationId })));
      }
      return row;
    },

    async findById(id) {
      const [row] = await header().where(eq(stockCounts.id, id));
      if (!row) return undefined;
      const covered = await executor
        .select({
          id: presentations.id,
          code: presentations.code,
          productName: products.name,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
        })
        .from(stockCountProducts)
        .innerJoin(presentations, eq(presentations.id, stockCountProducts.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(stockCountProducts.countId, id))
        .orderBy(asc(presentations.code));
      const lines = await executor
        .select({
          id: stockCountLines.id,
          presentation: {
            id: presentations.id,
            code: presentations.code,
            productName: products.name,
            content: presentations.content,
            unit: presentations.unit,
            saleUnit: presentations.saleUnit,
          },
          lot: { id: lots.id, code: lots.code, expiresOn: lots.expiresOn },
          counted: stockCountLines.countedQuantity,
          system: stockCountLines.systemQuantity,
        })
        .from(stockCountLines)
        .innerJoin(lots, eq(lots.id, stockCountLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(stockCountLines.countId, id))
        .orderBy(asc(presentations.code), asc(lots.code));
      return { ...row, products: covered, lines } satisfies CountView;
    },

    async list() {
      const [rows, totals, partials] = await Promise.all([
        header().orderBy(desc(stockCounts.countDate), desc(stockCounts.createdAt)),
        executor
          .select({ countId: stockCountLines.countId, lines: count() })
          .from(stockCountLines)
          .where(isNotNull(stockCountLines.countedQuantity))
          .groupBy(stockCountLines.countId),
        executor.selectDistinct({ countId: stockCountProducts.countId }).from(stockCountProducts),
      ]);
      const counted = new Map(totals.map((total) => [total.countId, total.lines]));
      const partial = new Set(partials.map((row) => row.countId));
      return rows.map((row) => ({
        ...row,
        lineCount: counted.get(row.id) ?? 0,
        partial: partial.has(row.id),
      }));
    },

    async activeIn(warehouseId) {
      const [row] = await executor
        .select({ id: stockCounts.id })
        .from(stockCounts)
        .where(
          and(eq(stockCounts.warehouseId, warehouseId), inArray(stockCounts.status, ["open", "submitted"])),
        );
      return row;
    },

    async hasApproved(warehouseId) {
      const total = await executor.$count(
        stockCounts,
        and(eq(stockCounts.warehouseId, warehouseId), eq(stockCounts.status, "approved")),
      );
      return total > 0;
    },

    async warehousesWithOpening() {
      const rows = await executor
        .selectDistinct({ warehouseId: stockCounts.warehouseId })
        .from(stockCounts)
        .where(eq(stockCounts.status, "approved"));
      return rows.map((row) => row.warehouseId);
    },

    async saveLine(countId, lotId, counted, enteredBy) {
      await executor
        .insert(stockCountLines)
        .values({ countId, lotId, countedQuantity: counted.toDecimalString(), enteredBy })
        .onConflictDoUpdate({
          target: [stockCountLines.countId, stockCountLines.lotId],
          set: { countedQuantity: counted.toDecimalString(), enteredBy, updatedAt: new Date() },
        });
    },

    async removeLine(countId, lineId) {
      const removed = await executor
        .delete(stockCountLines)
        .where(and(eq(stockCountLines.id, lineId), eq(stockCountLines.countId, countId)))
        .returning({ id: stockCountLines.id });
      if (removed.length === 0)
        throw new DomainError("NOT_FOUND", { entity: "stock_count_line", id: lineId });
    },

    async saveSystemQuantities(countId, held) {
      for (const { lotId, quantity } of held) {
        await executor
          .insert(stockCountLines)
          .values({ countId, lotId, systemQuantity: quantity.toDecimalString() })
          .onConflictDoUpdate({
            target: [stockCountLines.countId, stockCountLines.lotId],
            set: { systemQuantity: quantity.toDecimalString() },
          });
      }
      // Lots counted that the system didn't hold were held as none.
      const heldLots = held.map((line) => line.lotId);
      await executor
        .update(stockCountLines)
        .set({ systemQuantity: "0" })
        .where(
          and(
            eq(stockCountLines.countId, countId),
            heldLots.length > 0 ? notInArray(stockCountLines.lotId, heldLots) : undefined,
          ),
        );
    },

    async clearSystemQuantities(countId) {
      await executor
        .delete(stockCountLines)
        .where(and(eq(stockCountLines.countId, countId), isNull(stockCountLines.countedQuantity)));
      await executor
        .update(stockCountLines)
        .set({ systemQuantity: null })
        .where(eq(stockCountLines.countId, countId));
    },

    async setStatus(countId, from, to, { actorId, reason, isOpening }) {
      const now = new Date();
      const updated = await executor
        .update(stockCounts)
        .set({
          status: to,
          ...(to === "submitted" ? { submittedBy: actorId, submittedAt: now } : {}),
          ...(to === "open" ? { submittedBy: null, submittedAt: null } : {}),
          ...(to === "approved" || to === "cancelled"
            ? { decidedBy: actorId, decidedAt: now, reason: reason ?? null }
            : {}),
          ...(isOpening !== undefined ? { isOpening } : {}),
        })
        .where(and(eq(stockCounts.id, countId), eq(stockCounts.status, from)))
        .returning({ id: stockCounts.id });
      if (updated.length === 0)
        throw new DomainError("INVALID_STATE", { entity: "stock_count", id: countId });
    },
  };
}
