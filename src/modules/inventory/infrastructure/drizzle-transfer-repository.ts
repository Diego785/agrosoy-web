import { and, asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { TransferRepository, TransferView } from "../application/inventory-ports";
import { lots, warehouses, warehouseTransferLines, warehouseTransfers } from "./inventory.tables";

const origin = alias(warehouses, "origin");
const destination = alias(warehouses, "destination");
const shipper = alias(users, "shipper");
const receiver = alias(users, "receiver");
const voider = alias(users, "voider");

export function drizzleTransferRepository(executor: DbExecutor): TransferRepository {
  const header = () =>
    executor
      .select({
        transfer: warehouseTransfers,
        from: { id: origin.id, name: origin.name, keeperId: origin.keeperId },
        to: { id: destination.id, name: destination.name, keeperId: destination.keeperId },
        shippedByName: shipper.name,
        receivedByName: receiver.name,
        voidedByName: voider.name,
      })
      .from(warehouseTransfers)
      .innerJoin(origin, eq(origin.id, warehouseTransfers.fromWarehouseId))
      .innerJoin(destination, eq(destination.id, warehouseTransfers.toWarehouseId))
      .leftJoin(shipper, sql`${shipper.id}::text = ${warehouseTransfers.shippedBy}`)
      .leftJoin(receiver, sql`${receiver.id}::text = ${warehouseTransfers.receivedBy}`)
      .leftJoin(voider, sql`${voider.id}::text = ${warehouseTransfers.voidedBy}`);
  type Row = Awaited<ReturnType<typeof header>>[number];
  const view = (row: Row): Omit<TransferView, "lines"> => ({
    id: row.transfer.id,
    status: row.transfer.status,
    shippedOn: row.transfer.shippedOn,
    receivedOn: row.transfer.receivedOn,
    from: row.from,
    to: row.to,
    observations: row.transfer.observations,
    receiptNote: row.transfer.receiptNote,
    shippedByName: row.shippedByName,
    receivedByName: row.receivedByName,
    voided:
      row.transfer.voidedAt && row.transfer.voidReason
        ? { at: row.transfer.voidedAt, byName: row.voidedByName, reason: row.transfer.voidReason }
        : null,
  });

  return {
    async insert(transfer, shippedBy) {
      const [row] = await executor
        .insert(warehouseTransfers)
        .values({
          fromWarehouseId: transfer.fromWarehouseId,
          toWarehouseId: transfer.toWarehouseId,
          shippedOn: transfer.shippedOn,
          observations: transfer.observations,
          shippedBy,
        })
        .returning({ id: warehouseTransfers.id });
      if (!row) throw new Error("Insert returned no transfer");
      await executor.insert(warehouseTransferLines).values(
        transfer.lines.map((line) => ({
          transferId: row.id,
          lotId: line.lotId,
          quantity: line.quantity.toDecimalString(),
        })),
      );
      return row;
    },

    async findById(id) {
      const [row] = await header().where(eq(warehouseTransfers.id, id));
      if (!row) return undefined;
      const lines = await executor
        .select({
          id: warehouseTransferLines.id,
          presentation: {
            id: presentations.id,
            code: presentations.code,
            productName: products.name,
            content: presentations.content,
            unit: presentations.unit,
            saleUnit: presentations.saleUnit,
          },
          lot: { id: lots.id, code: lots.code, expiresOn: lots.expiresOn },
          quantity: warehouseTransferLines.quantity,
          received: warehouseTransferLines.receivedQuantity,
        })
        .from(warehouseTransferLines)
        .innerJoin(lots, eq(lots.id, warehouseTransferLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(warehouseTransferLines.transferId, id))
        .orderBy(asc(products.comparisonName), asc(presentations.content), asc(lots.code));
      return { ...view(row), lines };
    },

    async list({ status }) {
      const [rows, totals] = await Promise.all([
        header()
          .where(status ? eq(warehouseTransfers.status, status) : undefined)
          .orderBy(desc(warehouseTransfers.shippedOn), desc(warehouseTransfers.createdAt)),
        executor
          .select({
            transferId: warehouseTransferLines.transferId,
            lines: sql<number>`count(*)::int`,
            short: sql<boolean>`bool_or(${warehouseTransferLines.receivedQuantity} < ${warehouseTransferLines.quantity})`,
          })
          .from(warehouseTransferLines)
          .groupBy(warehouseTransferLines.transferId),
      ]);
      const byTransfer = new Map(totals.map((total) => [total.transferId, total]));
      return rows.map((row) => ({
        ...view(row),
        lineCount: byTransfer.get(row.transfer.id)?.lines ?? 0,
        hasDifferences: byTransfer.get(row.transfer.id)?.short ?? false,
      }));
    },

    async markReceived(id, { receivedOn, note, received }, actorId) {
      const updated = await executor
        .update(warehouseTransfers)
        .set({
          status: "received",
          receivedOn,
          receiptNote: note,
          receivedBy: actorId,
          receivedAt: new Date(),
        })
        .where(and(eq(warehouseTransfers.id, id), eq(warehouseTransfers.status, "in_transit")))
        .returning({ id: warehouseTransfers.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "warehouse_transfer", id });
      for (const [lineId, quantity] of received) {
        await executor
          .update(warehouseTransferLines)
          .set({ receivedQuantity: quantity.toDecimalString() })
          .where(and(eq(warehouseTransferLines.id, lineId), eq(warehouseTransferLines.transferId, id)));
      }
    },

    async markVoided(id, reason, actorId) {
      const updated = await executor
        .update(warehouseTransfers)
        .set({ status: "voided", voidReason: reason, voidedBy: actorId, voidedAt: new Date() })
        .where(and(eq(warehouseTransfers.id, id), eq(warehouseTransfers.status, "in_transit")))
        .returning({ id: warehouseTransfers.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "warehouse_transfer", id });
    },
  };
}
