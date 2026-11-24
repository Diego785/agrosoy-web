import { and, asc, desc, eq, exists, gte, lte, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { PurchaseRepository, PurchaseView, SupplierRepository } from "../application/inventory-ports";
import { purchaseLineTotal } from "../domain/purchase";
import { SUPPLIER_NAME_KEY, lots, purchaseLines, purchases, suppliers, warehouses } from "./inventory.tables";

function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  return write().catch((error: unknown) => {
    if (violatedUniqueConstraint(error) === SUPPLIER_NAME_KEY) {
      throw new DomainError("DUPLICATE", { field: "name" });
    }
    throw error;
  });
}

const supplierColumns = {
  id: suppliers.id,
  name: suppliers.name,
  taxId: suppliers.taxId,
  phone: suppliers.phone,
  contact: suppliers.contact,
  isActive: suppliers.isActive,
};

export function drizzleSupplierRepository(executor: DbExecutor): SupplierRepository {
  return {
    async insert(supplier) {
      const [row] = await uniqueName(() =>
        executor.insert(suppliers).values(supplier).returning({ id: suppliers.id }),
      );
      if (!row) throw new Error("Insert returned no supplier");
      return row;
    },

    async update(id, supplier) {
      const updated = await uniqueName(() =>
        executor.update(suppliers).set(supplier).where(eq(suppliers.id, id)).returning({ id: suppliers.id }),
      );
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "supplier", id });
    },

    async setActive(id, active) {
      const updated = await executor
        .update(suppliers)
        .set({ isActive: active })
        .where(eq(suppliers.id, id))
        .returning({ id: suppliers.id });
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "supplier", id });
    },

    async findById(id) {
      const [row] = await executor.select(supplierColumns).from(suppliers).where(eq(suppliers.id, id));
      return row;
    },

    list() {
      return executor
        .select(supplierColumns)
        .from(suppliers)
        .orderBy(desc(suppliers.isActive), asc(suppliers.comparisonName));
    },
  };
}

const creator = alias(users, "creator");
const voider = alias(users, "voider");

export function drizzlePurchaseRepository(executor: DbExecutor): PurchaseRepository {
  const header = () =>
    executor
      .select({
        purchase: purchases,
        supplier: { id: suppliers.id, name: suppliers.name },
        warehouse: { id: warehouses.id, name: warehouses.name },
        createdByName: creator.name,
        voidedByName: voider.name,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .innerJoin(warehouses, eq(warehouses.id, purchases.warehouseId))
      .leftJoin(creator, sql`${creator.id}::text = ${purchases.createdBy}`)
      .leftJoin(voider, sql`${voider.id}::text = ${purchases.voidedBy}`);
  type Row = Awaited<ReturnType<typeof header>>[number];
  const view = (row: Row): Omit<PurchaseView, "lines"> => ({
    id: row.purchase.id,
    status: row.purchase.status,
    purchaseDate: row.purchase.purchaseDate,
    supplier: row.supplier,
    warehouse: row.warehouse,
    terms: row.purchase.terms,
    exchangeRate: row.purchase.exchangeRate,
    invoiceNumber: row.purchase.invoiceNumber,
    observations: row.purchase.observations,
    total: row.purchase.total,
    createdByName: row.createdByName,
    voided:
      row.purchase.voidedAt && row.purchase.voidReason
        ? { at: row.purchase.voidedAt, byName: row.voidedByName, reason: row.purchase.voidReason }
        : null,
  });

  return {
    async insert(purchase, createdBy) {
      const [row] = await executor
        .insert(purchases)
        .values({
          supplierId: purchase.supplierId,
          warehouseId: purchase.warehouseId,
          purchaseDate: purchase.purchaseDate,
          terms: purchase.terms,
          exchangeRate: purchase.exchangeRate.toDecimalString(),
          invoiceNumber: purchase.invoiceNumber,
          observations: purchase.observations,
          total: purchase.total.toDecimalString(),
          createdBy,
        })
        .returning({ id: purchases.id });
      if (!row) throw new Error("Insert returned no purchase");
      await executor.insert(purchaseLines).values(
        purchase.lines.map((line) => ({
          purchaseId: row.id,
          lotId: line.lotId,
          quantity: line.quantity.toDecimalString(),
          unitPrice: line.unitPrice.toDecimalString(),
          total: purchaseLineTotal(line).toDecimalString(),
        })),
      );
      return row;
    },

    async findById(id) {
      const [row] = await header().where(eq(purchases.id, id));
      if (!row) return undefined;
      const lines = await executor
        .select({
          id: purchaseLines.id,
          presentation: {
            id: presentations.id,
            code: presentations.code,
            productName: products.name,
            content: presentations.content,
            unit: presentations.unit,
            saleUnit: presentations.saleUnit,
          },
          lot: { id: lots.id, code: lots.code, expiresOn: lots.expiresOn },
          quantity: purchaseLines.quantity,
          unitPrice: purchaseLines.unitPrice,
          total: purchaseLines.total,
        })
        .from(purchaseLines)
        .innerJoin(lots, eq(lots.id, purchaseLines.lotId))
        .innerJoin(presentations, eq(presentations.id, lots.presentationId))
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(eq(purchaseLines.purchaseId, id))
        .orderBy(asc(products.comparisonName), asc(presentations.content), asc(lots.code));
      return { ...view(row), lines };
    },

    async list({ supplierId, presentationId, from, to }) {
      const rows = await header()
        .where(
          and(
            supplierId ? eq(purchases.supplierId, supplierId) : undefined,
            from ? gte(purchases.purchaseDate, from) : undefined,
            to ? lte(purchases.purchaseDate, to) : undefined,
            presentationId
              ? exists(
                  executor
                    .select({ id: purchaseLines.id })
                    .from(purchaseLines)
                    .innerJoin(lots, eq(lots.id, purchaseLines.lotId))
                    .where(
                      and(
                        eq(purchaseLines.purchaseId, purchases.id),
                        eq(lots.presentationId, presentationId),
                      ),
                    ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(purchases.purchaseDate), desc(purchases.createdAt));
      return rows.map(view);
    },

    async markVoided(id, reason, actorId) {
      const updated = await executor
        .update(purchases)
        .set({ status: "voided", voidReason: reason, voidedBy: actorId, voidedAt: new Date() })
        .where(and(eq(purchases.id, id), ne(purchases.status, "voided")))
        .returning({ id: purchases.id });
      if (updated.length === 0) throw new DomainError("INVALID_STATE", { entity: "purchase", id });
    },
  };
}
