import { and, asc, count, desc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { WithdrawalRepository, WithdrawalView } from "../application/inventory-ports";
import { lots, warehouses, withdrawalLines, withdrawals } from "./inventory.tables";

const technician = alias(users, "technician");
const recorder = alias(users, "recorder");
const confirmer = alias(users, "confirmer");
const voider = alias(users, "voider");

export function drizzleWithdrawalRepository(executor: DbExecutor): WithdrawalRepository {
  const header = () =>
    executor
      .select({
        withdrawal: withdrawals,
        warehouse: { id: warehouses.id, name: warehouses.name, keeperId: warehouses.keeperId },
        technician: { id: technician.id, name: technician.name },
        recordedByName: recorder.name,
        confirmedByName: confirmer.name,
        voidedByName: voider.name,
      })
      .from(withdrawals)
      .innerJoin(warehouses, eq(warehouses.id, withdrawals.warehouseId))
      .innerJoin(technician, eq(technician.id, withdrawals.technicianId))
      .leftJoin(recorder, sql`${recorder.id}::text = ${withdrawals.recordedBy}`)
      .leftJoin(confirmer, sql`${confirmer.id}::text = ${withdrawals.confirmedBy}`)
      .leftJoin(voider, sql`${voider.id}::text = ${withdrawals.voidedBy}`);
  type Row = Awaited<ReturnType<typeof header>>[number];
  const view = (row: Row): Omit<WithdrawalView, "lines"> => ({
    id: row.withdrawal.id,
    direction: row.withdrawal.direction,
    status: row.withdrawal.status,
    withdrawalDate: row.withdrawal.withdrawalDate,
    warehouse: row.warehouse,
    technician: row.technician,
    observations: row.withdrawal.observations,
    recordedBy: row.withdrawal.recordedBy,
    recordedByName: row.recordedByName,
    confirmed: row.withdrawal.confirmedAt
      ? { at: row.withdrawal.confirmedAt, byName: row.confirmedByName }
      : null,
    voided:
      row.withdrawal.voidedAt && row.withdrawal.voidReason
        ? { at: row.withdrawal.voidedAt, byName: row.voidedByName, reason: row.withdrawal.voidReason }
        : null,
  });

  return {
    async insert(withdrawal, recordedBy) {
      const [row] = await executor
        .insert(withdrawals)
        .values({
          direction: withdrawal.direction,
          withdrawalDate: withdrawal.withdrawalDate,
          warehouseId: withdrawal.warehouseId,
          technicianId: withdrawal.technicianId,
          observations: withdrawal.observations,
          recordedBy,
        })
        .returning({ id: withdrawals.id });
      if (!row) throw new Error("Insert returned no withdrawal");
      await executor.insert(withdrawalLines).values(
        withdrawal.lines.map((line) => ({
          withdrawalId: row.id,
          lotId: line.lotId,
          quantity: line.quantity.toDecimalString(),
        })),
      );
      return row;
    },

    async findById(id) {
      const [row] = await header().where(eq(withdrawals.id, id));
      if (!row) return undefined;
      const lines = await executor
        .select({
          id: withdrawalLines.id,
          presentation: {
            id: presentations.id,
            code: presentations.code,
            productName: products.name,
            content: presentations.content,
            unit: presentations.unit,
            saleUnit: presentations.saleUnit,
          },
          lot: { id: lots.id, code: lots.code, expiresOn: lots.expiresOn },
          quantity: withdrawalLines.quantity,
        })
        .from(withdrawalLines)
        .innerJoin(lots, eq(lots.id, withdrawalLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(withdrawalLines.withdrawalId, id))
        .orderBy(asc(products.comparisonName), asc(presentations.content), asc(lots.code));
      return { ...view(row), lines };
    },

    async list({ status }) {
      const [rows, totals] = await Promise.all([
        header()
          .where(status ? eq(withdrawals.status, status) : undefined)
          .orderBy(desc(withdrawals.withdrawalDate), desc(withdrawals.createdAt)),
        executor
          .select({ withdrawalId: withdrawalLines.withdrawalId, lines: count() })
          .from(withdrawalLines)
          .groupBy(withdrawalLines.withdrawalId),
      ]);
      const lineCount = new Map(totals.map((total) => [total.withdrawalId, total.lines]));
      return rows.map((row) => ({ ...view(row), lineCount: lineCount.get(row.withdrawal.id) ?? 0 }));
    },

    async markConfirmed(id, actorId) {
      const updated = await executor
        .update(withdrawals)
        .set({ status: "confirmed", confirmedBy: actorId, confirmedAt: new Date() })
        .where(and(eq(withdrawals.id, id), eq(withdrawals.status, "recorded")))
        .returning({ id: withdrawals.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "withdrawal", id });
    },

    async markVoided(id, reason, actorId) {
      const updated = await executor
        .update(withdrawals)
        .set({ status: "voided", voidReason: reason, voidedBy: actorId, voidedAt: new Date() })
        .where(and(eq(withdrawals.id, id), ne(withdrawals.status, "voided")))
        .returning({ id: withdrawals.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "withdrawal", id });
    },
  };
}
