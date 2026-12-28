import { and, asc, eq, gt, ilike, or, sql } from "drizzle-orm";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { deliveryNotes } from "@/modules/sales/infrastructure/notes.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { StockReader } from "../application/inventory-ports";
import { alias } from "drizzle-orm/pg-core";
import {
  lots,
  stockMovements,
  technicianStock,
  warehouseStock,
  warehouses,
  warehouseTransferLines,
  warehouseTransfers,
} from "./inventory.tables";

const origin = alias(warehouses, "origin");
const destination = alias(warehouses, "destination");

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

const presentationColumns = {
  id: presentations.id,
  code: presentations.code,
  productName: products.name,
  content: presentations.content,
  unit: presentations.unit,
  saleUnit: presentations.saleUnit,
};
const lotColumns = { id: lots.id, code: lots.code, expiresOn: lots.expiresOn };

export function drizzleStockReader(executor: DbExecutor): StockReader {
  return {
    async warehouseStock({ warehouseId, text }) {
      return executor
        .select({
          warehouse: { id: warehouses.id, name: warehouses.name },
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: warehouseStock.quantity,
        })
        .from(warehouseStock)
        .innerJoin(warehouses, eq(warehouses.id, warehouseStock.warehouseId))
        .innerJoin(lots, eq(lots.id, warehouseStock.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(
          and(
            gt(warehouseStock.quantity, "0"),
            warehouseId ? eq(warehouseStock.warehouseId, warehouseId) : undefined,
            text
              ? or(ilike(products.comparisonName, `%${escapeLike(text)}%`), eq(presentations.code, text))
              : undefined,
          ),
        )
        .orderBy(
          asc(warehouses.comparisonName),
          asc(presentations.code),
          // Lots expiring first come first; those without an expiry last.
          sql`${lots.expiresOn} asc nulls last`,
          asc(lots.code),
        );
    },

    async technicianStock() {
      return executor
        .select({
          technician: { id: users.id, name: users.name },
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: technicianStock.quantity,
        })
        .from(technicianStock)
        .innerJoin(users, eq(users.id, technicianStock.technicianId))
        .innerJoin(lots, eq(lots.id, technicianStock.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(gt(technicianStock.quantity, "0"))
        .orderBy(asc(users.name), asc(presentations.code), asc(lots.code));
    },

    async inTransit() {
      return executor
        .select({
          transferId: warehouseTransfers.id,
          shippedOn: warehouseTransfers.shippedOn,
          from: { id: origin.id, name: origin.name },
          to: { id: destination.id, name: destination.name },
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: warehouseTransferLines.quantity,
        })
        .from(warehouseTransferLines)
        .innerJoin(warehouseTransfers, eq(warehouseTransfers.id, warehouseTransferLines.transferId))
        .innerJoin(origin, eq(origin.id, warehouseTransfers.fromWarehouseId))
        .innerJoin(destination, eq(destination.id, warehouseTransfers.toWarehouseId))
        .innerJoin(lots, eq(lots.id, warehouseTransferLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(warehouseTransfers.status, "in_transit"))
        .orderBy(asc(warehouseTransfers.shippedOn), asc(presentations.code), asc(lots.code));
    },

    async presentation(id) {
      const [row] = await executor
        .select(presentationColumns)
        .from(presentations)
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(presentations.id, id));
      return row;
    },

    async kardex(warehouseId, presentationId) {
      const rows = await executor
        .select({
          id: stockMovements.id,
          date: stockMovements.movementDate,
          kind: stockMovements.kind,
          lot: { id: lots.id, code: lots.code },
          quantity: stockMovements.quantity,
          sourceType: stockMovements.sourceType,
          sourceId: stockMovements.sourceId,
          reversesMovementId: stockMovements.reversesMovementId,
          createdByName: users.name,
          noteStatus: deliveryNotes.status,
        })
        .from(stockMovements)
        .innerJoin(lots, eq(lots.id, stockMovements.lotId))
        .leftJoin(users, sql`${users.id}::text = ${stockMovements.createdBy}`)
        .leftJoin(
          deliveryNotes,
          and(eq(stockMovements.sourceType, "delivery_note"), eq(deliveryNotes.id, stockMovements.sourceId)),
        )
        .where(and(eq(stockMovements.warehouseId, warehouseId), eq(lots.presentationId, presentationId)))
        .orderBy(asc(stockMovements.movementDate), asc(stockMovements.seq));
      return rows.map(({ sourceType, sourceId, reversesMovementId, noteStatus, ...row }) => ({
        ...row,
        source: { type: sourceType, id: sourceId },
        isReversal: reversesMovementId !== null,
        isCorrection: reversesMovementId !== null && noteStatus === "confirmed",
      }));
    },

    async technicianKardex(technicianId) {
      const rows = await executor
        .select({
          id: stockMovements.id,
          date: stockMovements.movementDate,
          kind: stockMovements.kind,
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: stockMovements.quantity,
          sourceType: stockMovements.sourceType,
          sourceId: stockMovements.sourceId,
          reversesMovementId: stockMovements.reversesMovementId,
          createdByName: users.name,
          noteNumber: deliveryNotes.number,
          noteStatus: deliveryNotes.status,
          customerName: customers.name,
        })
        .from(stockMovements)
        .innerJoin(lots, eq(lots.id, stockMovements.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .leftJoin(users, sql`${users.id}::text = ${stockMovements.createdBy}`)
        .leftJoin(
          deliveryNotes,
          and(eq(stockMovements.sourceType, "delivery_note"), eq(deliveryNotes.id, stockMovements.sourceId)),
        )
        .leftJoin(customers, eq(customers.id, deliveryNotes.customerId))
        .where(eq(stockMovements.technicianId, technicianId))
        .orderBy(asc(stockMovements.movementDate), asc(stockMovements.seq));
      return rows.map(
        ({ sourceType, sourceId, reversesMovementId, noteNumber, noteStatus, customerName, ...row }) => ({
          ...row,
          source: { type: sourceType, id: sourceId },
          isReversal: reversesMovementId !== null,
          isCorrection: reversesMovementId !== null && noteStatus === "confirmed",
          note: customerName === null ? null : { number: noteNumber, customerName },
        }),
      );
    },

    async technician(id) {
      const [row] = await executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, id));
      return row;
    },
  };
}
