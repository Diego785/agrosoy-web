import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedCheckConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { LotRepository, StockLedger } from "../application/inventory-ports";
import type { StockPosting } from "../domain/stock";
import {
  TECHNICIAN_STOCK_CHECK,
  WAREHOUSE_STOCK_CHECK,
  lots,
  stockMovements,
  technicianStock,
  warehouseStock,
} from "./inventory.tables";

export function drizzleLotRepository(executor: DbExecutor): LotRepository {
  const byCode = (presentationId: string, comparisonCode: string) =>
    and(eq(lots.presentationId, presentationId), eq(lots.comparisonCode, comparisonCode));
  const columns = {
    id: lots.id,
    presentationId: lots.presentationId,
    code: lots.code,
    expiresOn: lots.expiresOn,
  };

  return {
    async findOrCreate(lot, createdBy) {
      await executor
        .insert(lots)
        .values({ ...lot, createdBy })
        .onConflictDoNothing({ target: [lots.presentationId, lots.comparisonCode] });
      if (lot.expiresOn) {
        await executor
          .update(lots)
          .set({ expiresOn: lot.expiresOn })
          .where(and(byCode(lot.presentationId, lot.comparisonCode), isNull(lots.expiresOn)));
      }
      const [row] = await executor
        .select(columns)
        .from(lots)
        .where(byCode(lot.presentationId, lot.comparisonCode));
      if (!row) throw new Error("Lot was neither found nor created");
      return row;
    },

    async findById(id) {
      const [row] = await executor.select(columns).from(lots).where(eq(lots.id, id));
      return row;
    },

    async setExpiry(id, expiresOn) {
      await executor.update(lots).set({ expiresOn }).where(eq(lots.id, id));
    },
  };
}

/** Adds up the postings per location and lot: one balance row is moved once per statement. */
function netPerKey(postings: readonly StockPosting[], keyOf: (posting: StockPosting) => string | undefined) {
  const totals = new Map<string, Quantity>();
  for (const posting of postings) {
    const key = keyOf(posting);
    if (key) totals.set(key, (totals.get(key) ?? Quantity.zero()).add(posting.quantity));
  }
  return [...totals].map(([key, quantity]) => {
    const [owner = "", lotId = ""] = key.split("|");
    return { owner, lotId, quantity: quantity.toDecimalString() };
  });
}

export function drizzleStockLedger(executor: DbExecutor): StockLedger {
  async function warehouseQuantity(warehouseId: string, lotId: string) {
    const [row] = await executor
      .select({ quantity: warehouseStock.quantity })
      .from(warehouseStock)
      .where(and(eq(warehouseStock.warehouseId, warehouseId), eq(warehouseStock.lotId, lotId)));
    return row ? Quantity.parse(row.quantity) : Quantity.zero();
  }

  return {
    async append(postings, createdBy) {
      if (postings.length === 0) return;
      // A savepoint: a shortage leaves no movement and no balance behind, inside a use case's
      // transaction or not.
      await executor.transaction(async (tx) => {
        try {
          // Postgres checks a row before an upsert sees it already exists, so a balance is created
          // at zero first and then moved: going below zero is what fails the check (D7).
          for (const { owner, lotId, quantity } of netPerKey(postings, (posting) =>
            posting.location.warehouseId ? `${posting.location.warehouseId}|${posting.lotId}` : undefined,
          )) {
            await tx
              .insert(warehouseStock)
              .values({ warehouseId: owner, lotId, quantity: "0" })
              .onConflictDoNothing();
            await tx
              .update(warehouseStock)
              .set({ quantity: sql`${warehouseStock.quantity} + ${quantity}::numeric` })
              .where(and(eq(warehouseStock.warehouseId, owner), eq(warehouseStock.lotId, lotId)));
          }
          for (const { owner, lotId, quantity } of netPerKey(postings, (posting) =>
            posting.location.technicianId ? `${posting.location.technicianId}|${posting.lotId}` : undefined,
          )) {
            await tx
              .insert(technicianStock)
              .values({ technicianId: owner, lotId, quantity: "0" })
              .onConflictDoNothing();
            await tx
              .update(technicianStock)
              .set({ quantity: sql`${technicianStock.quantity} + ${quantity}::numeric` })
              .where(and(eq(technicianStock.technicianId, owner), eq(technicianStock.lotId, lotId)));
          }
        } catch (error) {
          const check = violatedCheckConstraint(error);
          if (check === WAREHOUSE_STOCK_CHECK || check === TECHNICIAN_STOCK_CHECK) {
            throw new DomainError("INSUFFICIENT_STOCK", {
              at: check === WAREHOUSE_STOCK_CHECK ? "warehouse" : "technician",
            });
          }
          throw error;
        }
        await tx.insert(stockMovements).values(
          postings.map((posting) => ({
            movementDate: posting.date,
            kind: posting.kind,
            warehouseId: posting.location.warehouseId ?? null,
            technicianId: posting.location.technicianId ?? null,
            lotId: posting.lotId,
            quantity: posting.quantity.toDecimalString(),
            sourceType: posting.source.type,
            sourceId: posting.source.id,
            reversesMovementId: posting.reversesMovementId,
            createdBy,
          })),
        );
      });
    },

    async movementsOf(source) {
      const rows = await executor
        .select()
        .from(stockMovements)
        .where(and(eq(stockMovements.sourceType, source.type), eq(stockMovements.sourceId, source.id)))
        .orderBy(asc(stockMovements.seq));
      return rows.map((row) => ({
        id: row.id,
        location: row.warehouseId
          ? { warehouseId: row.warehouseId }
          : { technicianId: row.technicianId ?? "" },
        lotId: row.lotId,
        date: row.movementDate,
        kind: row.kind,
        quantity: Quantity.parse(row.quantity),
        source: { type: row.sourceType, id: row.sourceId },
        reversesMovementId: row.reversesMovementId,
      }));
    },

    warehouseQuantity,

    async quantityAt(location, lotId) {
      if (location.warehouseId) return warehouseQuantity(location.warehouseId, lotId);
      const [row] = await executor
        .select({ quantity: technicianStock.quantity })
        .from(technicianStock)
        .where(
          and(
            eq(technicianStock.technicianId, location.technicianId ?? ""),
            eq(technicianStock.lotId, lotId),
          ),
        );
      return row ? Quantity.parse(row.quantity) : Quantity.zero();
    },

    async warehouseBalances(warehouseId) {
      const rows = await executor
        .select({
          lotId: warehouseStock.lotId,
          presentationId: lots.presentationId,
          quantity: warehouseStock.quantity,
        })
        .from(warehouseStock)
        .innerJoin(lots, eq(lots.id, warehouseStock.lotId))
        .where(and(eq(warehouseStock.warehouseId, warehouseId), sql`${warehouseStock.quantity} <> 0`));
      return rows.map((row) => ({ ...row, quantity: Quantity.parse(row.quantity) }));
    },

    async warehouseHasStock(warehouseId) {
      const total = await executor.$count(
        warehouseStock,
        and(eq(warehouseStock.warehouseId, warehouseId), gt(warehouseStock.quantity, "0")),
      );
      return total > 0;
    },
  };
}
