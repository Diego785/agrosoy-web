import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import {
  lots,
  purchaseLines,
  purchases,
  stockCountLines,
  stockCounts,
  stockMovements,
  suppliers,
  warehouses,
  warehouseTransfers,
  withdrawalLines,
  withdrawals,
} from "@/modules/inventory/infrastructure/inventory.tables";
import { deliveryNotes } from "@/modules/sales/infrastructure/notes.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { InventoryReportReader } from "../application/inventory-report-ports";

const presentationColumns = {
  id: presentations.id,
  code: presentations.code,
  productName: products.name,
  content: presentations.content,
  unit: presentations.unit,
  saleUnit: presentations.saleUnit,
};
const lotColumns = { id: lots.id, code: lots.code, expiresOn: lots.expiresOn };

/** Inventory and purchasing as reports read them, across modules, never writing (domain model). */
export function drizzleInventoryReportReader(executor: DbExecutor): InventoryReportReader {
  return {
    async presentationIds(productId) {
      const rows = await executor
        .select({ id: presentations.id })
        .from(presentations)
        .where(eq(presentations.productId, productId));
      return rows.map((row) => row.id);
    },

    async unconfirmedWithdrawalLines({ warehouseId }) {
      const technician = alias(users, "technician");
      return executor
        .select({
          withdrawalId: withdrawals.id,
          withdrawalDate: withdrawals.withdrawalDate,
          direction: withdrawals.direction,
          warehouse: { id: warehouses.id, name: warehouses.name },
          technician: { id: technician.id, name: technician.name },
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: withdrawalLines.quantity,
        })
        .from(withdrawalLines)
        .innerJoin(withdrawals, eq(withdrawals.id, withdrawalLines.withdrawalId))
        .innerJoin(warehouses, eq(warehouses.id, withdrawals.warehouseId))
        .innerJoin(technician, eq(technician.id, withdrawals.technicianId))
        .innerJoin(lots, eq(lots.id, withdrawalLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(
          and(
            eq(withdrawals.status, "recorded"),
            warehouseId ? eq(withdrawals.warehouseId, warehouseId) : undefined,
          ),
        )
        .orderBy(
          asc(withdrawals.withdrawalDate),
          asc(withdrawals.createdAt),
          asc(presentations.code),
          asc(lots.code),
        );
    },

    async movements({ warehouseId, productId, to }) {
      const creator = alias(users, "creator");
      const holder = alias(users, "holder");
      const origin = alias(warehouses, "origin");
      const destination = alias(warehouses, "destination");
      const from = (type: (typeof stockMovements.sourceType.enumValues)[number]) =>
        eq(stockMovements.sourceType, type);
      const rows = await executor
        .select({
          date: stockMovements.movementDate,
          kind: stockMovements.kind,
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: stockMovements.quantity,
          sourceType: stockMovements.sourceType,
          sourceId: stockMovements.sourceId,
          reversesMovementId: stockMovements.reversesMovementId,
          createdByName: creator.name,
          noteNumber: deliveryNotes.number,
          noteStatus: deliveryNotes.status,
          sheetNumber: deliveryNotes.sheetNumber,
          customerName: customers.name,
          supplierName: suppliers.name,
          invoiceNumber: purchases.invoiceNumber,
          fromWarehouseName: origin.name,
          toWarehouseName: destination.name,
          technicianName: holder.name,
        })
        .from(stockMovements)
        .innerJoin(lots, eq(lots.id, stockMovements.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .leftJoin(creator, sql`${creator.id}::text = ${stockMovements.createdBy}`)
        .leftJoin(deliveryNotes, and(from("delivery_note"), eq(deliveryNotes.id, stockMovements.sourceId)))
        .leftJoin(customers, eq(customers.id, deliveryNotes.customerId))
        .leftJoin(purchases, and(from("purchase"), eq(purchases.id, stockMovements.sourceId)))
        .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .leftJoin(
          warehouseTransfers,
          and(from("warehouse_transfer"), eq(warehouseTransfers.id, stockMovements.sourceId)),
        )
        .leftJoin(origin, eq(origin.id, warehouseTransfers.fromWarehouseId))
        .leftJoin(destination, eq(destination.id, warehouseTransfers.toWarehouseId))
        .leftJoin(withdrawals, and(from("withdrawal"), eq(withdrawals.id, stockMovements.sourceId)))
        .leftJoin(holder, eq(holder.id, withdrawals.technicianId))
        .where(
          and(
            eq(stockMovements.warehouseId, warehouseId),
            productId ? eq(presentations.productId, productId) : undefined,
            to ? lte(stockMovements.movementDate, to) : undefined,
          ),
        )
        .orderBy(asc(stockMovements.movementDate), asc(stockMovements.seq));
      return rows.map((row) => ({
        date: row.date,
        kind: row.kind,
        presentation: row.presentation,
        lot: row.lot,
        quantity: row.quantity,
        source: { type: row.sourceType, id: row.sourceId },
        isReversal: row.reversesMovementId !== null,
        isCorrection: row.reversesMovementId !== null && row.noteStatus === "confirmed",
        createdByName: row.createdByName,
        document: {
          noteNumber: row.noteNumber,
          sheetNumber: row.sheetNumber,
          customerName: row.customerName,
          supplierName: row.supplierName,
          invoiceNumber: row.invoiceNumber,
          fromWarehouseName: row.fromWarehouseName,
          toWarehouseName: row.toWarehouseName,
          technicianName: row.technicianName,
        },
      }));
    },

    async countLines({ warehouseId, productId, from, to }) {
      const counter = alias(users, "counter");
      return executor
        .select({
          countId: stockCounts.id,
          countDate: stockCounts.countDate,
          warehouse: { id: warehouses.id, name: warehouses.name },
          countedByName: counter.name,
          presentation: presentationColumns,
          lot: lotColumns,
          counted: stockCountLines.countedQuantity,
          system: stockCountLines.systemQuantity,
        })
        .from(stockCountLines)
        .innerJoin(stockCounts, eq(stockCounts.id, stockCountLines.countId))
        .innerJoin(warehouses, eq(warehouses.id, stockCounts.warehouseId))
        .innerJoin(lots, eq(lots.id, stockCountLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .leftJoin(counter, sql`${counter.id}::text = ${stockCounts.submittedBy}`)
        .where(
          and(
            eq(stockCounts.status, "approved"),
            eq(stockCounts.isOpening, false),
            warehouseId ? eq(stockCounts.warehouseId, warehouseId) : undefined,
            productId ? eq(presentations.productId, productId) : undefined,
            from ? gte(stockCounts.countDate, from) : undefined,
            to ? lte(stockCounts.countDate, to) : undefined,
          ),
        )
        .orderBy(
          asc(stockCounts.countDate),
          asc(stockCounts.decidedAt),
          asc(presentations.code),
          asc(lots.code),
        );
    },

    async purchaseLines({ supplierId, productId, warehouseId, from, to }) {
      return executor
        .select({
          purchaseId: purchases.id,
          purchaseDate: purchases.purchaseDate,
          supplier: { id: suppliers.id, name: suppliers.name },
          warehouse: { id: warehouses.id, name: warehouses.name },
          terms: purchases.terms,
          invoiceNumber: purchases.invoiceNumber,
          presentation: presentationColumns,
          lot: lotColumns,
          quantity: purchaseLines.quantity,
          unitPrice: purchaseLines.unitPrice,
          total: purchaseLines.total,
        })
        .from(purchaseLines)
        .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
        .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .innerJoin(warehouses, eq(warehouses.id, purchases.warehouseId))
        .innerJoin(lots, eq(lots.id, purchaseLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(
          and(
            eq(purchases.status, "confirmed"),
            supplierId ? eq(purchases.supplierId, supplierId) : undefined,
            productId ? eq(presentations.productId, productId) : undefined,
            warehouseId ? eq(purchases.warehouseId, warehouseId) : undefined,
            from ? gte(purchases.purchaseDate, from) : undefined,
            to ? lte(purchases.purchaseDate, to) : undefined,
          ),
        )
        .orderBy(
          asc(purchases.purchaseDate),
          asc(purchases.createdAt),
          asc(presentations.code),
          asc(lots.code),
        );
    },
  };
}
