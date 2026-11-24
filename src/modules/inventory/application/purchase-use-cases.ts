import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError, isDomainError } from "@/shared/domain/domain-error";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { optionalText } from "@/shared/domain/text";
import { purchaseLineTotal, purchasePostings, supplierRecord } from "../domain/purchase";
import { lotRecord } from "../domain/stock";
import type {
  InventoryLookups,
  LotRepository,
  PurchaseListItem,
  PurchaseRepository,
  PurchaseView,
  StockLedger,
  Supplier,
  SupplierRepository,
  WarehouseRepository,
} from "./inventory-ports";
import { countReasonSchema, purchaseSchema, purchaseSearchSchema, supplierSchema } from "./inventory-schemas";
import { postStock, reverseStock } from "./stock-service";

export type PurchaseDeps = {
  suppliers: SupplierRepository;
  purchases: PurchaseRepository;
  warehouses: WarehouseRepository;
  lots: LotRepository;
  stock: StockLedger;
  lookups: InventoryLookups;
  audit: AuditTrail;
  /** Today's business date in Bolivia; voids are dated the day they happen. */
  today: () => string;
};

// --- suppliers ------------------------------------------------------------------------------------

export async function listSuppliers(
  deps: Pick<PurchaseDeps, "suppliers">,
  actor: Actor,
): Promise<Supplier[]> {
  assertCan(actor, "purchases.manage");
  return deps.suppliers.list();
}

export async function getSupplier(
  deps: Pick<PurchaseDeps, "suppliers">,
  actor: Actor,
  supplierId: unknown,
): Promise<Supplier> {
  assertCan(actor, "purchases.manage");
  return findSupplier(deps.suppliers, supplierId);
}

export async function createSupplier(
  deps: Pick<PurchaseDeps, "suppliers" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "purchases.manage");
  const record = supplierRecord(validateInput(supplierSchema, input));
  const created = await deps.suppliers.insert(record);
  await deps.audit.record({
    actorId: actor.id,
    action: "purchases.create_supplier",
    entityType: "supplier",
    entityId: created.id,
    payload: { name: record.name },
  });
  return created;
}

export async function updateSupplier(
  deps: Pick<PurchaseDeps, "suppliers" | "audit">,
  actor: Actor,
  supplierId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "purchases.manage");
  const supplier = await findSupplier(deps.suppliers, supplierId);
  const record = supplierRecord(validateInput(supplierSchema, input));
  await deps.suppliers.update(supplier.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "purchases.update_supplier",
    entityType: "supplier",
    entityId: supplier.id,
    payload: { name: record.name, previousName: supplier.name },
  });
}

/** Suppliers are deactivated, never deleted: their purchases keep pointing at them. */
export async function setSupplierActive(
  deps: Pick<PurchaseDeps, "suppliers" | "audit">,
  actor: Actor,
  supplierId: unknown,
  active: boolean,
): Promise<void> {
  assertCan(actor, "purchases.manage");
  const supplier = await findSupplier(deps.suppliers, supplierId);
  if (supplier.isActive === active) return;
  await deps.suppliers.setActive(supplier.id, active);
  await deps.audit.record({
    actorId: actor.id,
    action: active ? "purchases.reactivate_supplier" : "purchases.deactivate_supplier",
    entityType: "supplier",
    entityId: supplier.id,
    payload: { name: supplier.name },
  });
}

// --- purchases ------------------------------------------------------------------------------------

/**
 * A purchase received into the warehouse it names (D57): each line's lot is found or created with
 * its expiry, and its quantity enters the warehouse's stock at once.
 */
export async function recordPurchase(
  deps: Pick<PurchaseDeps, "suppliers" | "purchases" | "warehouses" | "lots" | "stock" | "lookups" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "purchases.manage");
  const data = validateInput(purchaseSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const fail = (field: string, message: string) => (fieldErrors[field] = [message]);
  const [supplier, warehouse] = await Promise.all([
    deps.suppliers.findById(data.supplierId),
    deps.warehouses.findById(data.warehouseId),
  ]);
  if (!supplier?.isActive) fail("supplierId", "Elige un proveedor activo.");
  if (!warehouse?.isActive) fail("warehouseId", "Elige un almacén activo.");
  const rate = ExchangeRate.parse(data.exchangeRate);
  for (const [index, line] of data.lines.entries()) {
    if (!(await deps.lookups.isActivePresentation(line.presentationId))) {
      fail(`lines.${index}.presentationId`, "Elige un producto activo.");
    }
    if (Quantity.parse(line.quantity).isZero())
      fail(`lines.${index}.quantity`, "La cantidad debe ser mayor que 0.");
  }
  if (Object.keys(fieldErrors).length > 0 || !supplier || !warehouse) {
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  }

  const lines = [];
  for (const line of data.lines) {
    const lot = await deps.lots.findOrCreate(
      lotRecord({ presentationId: line.presentationId, code: line.lotCode, expiresOn: line.expiresOn }),
      actor.id,
    );
    lines.push({
      lotId: lot.id,
      quantity: Quantity.parse(line.quantity),
      unitPrice: Money.parse(line.unitPrice),
    });
  }
  const total = Money.sum(lines.map(purchaseLineTotal));
  const created = await deps.purchases.insert(
    {
      supplierId: supplier.id,
      warehouseId: warehouse.id,
      purchaseDate: data.purchaseDate,
      terms: data.terms,
      exchangeRate: rate,
      invoiceNumber: optionalText(data.invoiceNumber) ?? null,
      observations: optionalText(data.observations) ?? null,
      lines,
      total,
    },
    actor.id,
  );
  await postStock(
    deps.stock,
    purchasePostings({ purchaseId: created.id, warehouseId: warehouse.id, date: data.purchaseDate, lines }),
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "purchases.record_purchase",
    entityType: "purchase",
    entityId: created.id,
    payload: {
      name: supplier.name,
      warehouse: warehouse.name,
      total: total.toDecimalString(),
      lines: lines.length,
    },
  });
  return created;
}

/** The purchase history, filtered to compare costs by supplier, product and period (proposal, M9). */
export async function listPurchases(
  deps: Pick<PurchaseDeps, "purchases">,
  actor: Actor,
  input: unknown,
): Promise<PurchaseListItem[]> {
  assertCan(actor, "purchases.manage");
  return deps.purchases.list(validateInput(purchaseSearchSchema, input));
}

export async function getPurchase(
  deps: Pick<PurchaseDeps, "purchases">,
  actor: Actor,
  purchaseId: unknown,
): Promise<PurchaseView> {
  assertCan(actor, "purchases.manage");
  const id = validateInput(z.uuid(), purchaseId);
  const purchase = await deps.purchases.findById(id);
  if (!purchase) throw new DomainError("NOT_FOUND", { entity: "purchase", id });
  return purchase;
}

/** A purchase entered by mistake is voided with a reason while its stock is still in the warehouse (D6). */
export async function voidPurchase(
  deps: Pick<PurchaseDeps, "purchases" | "stock" | "audit" | "today">,
  actor: Actor,
  purchaseId: unknown,
  input: unknown,
): Promise<void> {
  const purchase = await getPurchase(deps, actor, purchaseId);
  const { reason } = validateInput(countReasonSchema, input);
  if (purchase.status === "voided") throw new DomainError("INVALID_STATE", { status: purchase.status });
  await deps.purchases.markVoided(purchase.id, reason, actor.id);
  try {
    await reverseStock(deps.stock, { type: "purchase", id: purchase.id }, deps.today(), actor.id);
  } catch (error) {
    if (isDomainError(error) && error.code === "INSUFFICIENT_STOCK") {
      throw new DomainError("VALIDATION_FAILED", {
        fieldErrors: { reason: ["Ya salió del almacén parte de lo comprado: no se puede anular."] },
      });
    }
    throw error;
  }
  await deps.audit.record({
    actorId: actor.id,
    action: "purchases.void_purchase",
    entityType: "purchase",
    entityId: purchase.id,
    payload: { name: purchase.supplier.name, reason },
  });
}

async function findSupplier(suppliers: SupplierRepository, supplierId: unknown): Promise<Supplier> {
  const id = validateInput(z.uuid(), supplierId);
  const supplier = await suppliers.findById(id);
  if (!supplier) throw new DomainError("NOT_FOUND", { entity: "supplier", id });
  return supplier;
}
