import type { Money } from "@/shared/domain/money";
import type { Quantity } from "@/shared/domain/quantity";
import { cleanText, normalizeForComparison } from "@/shared/domain/text";
import { stockPosting, type StockPosting } from "./stock";

/** Who Agrosoil buys from (M9). */
export type SupplierRecord = {
  name: string;
  comparisonName: string;
  taxId: string | null;
  phone: string | null;
  contact: string | null;
};

export function supplierRecord(input: {
  name: string;
  taxId?: string | null;
  phone?: string | null;
  contact?: string | null;
}): SupplierRecord {
  const name = cleanText(input.name);
  const optional = (value: string | null | undefined) => (value ? cleanText(value) || null : null);
  return {
    name,
    comparisonName: normalizeForComparison(name),
    taxId: optional(input.taxId),
    phone: optional(input.phone),
    contact: optional(input.contact),
  };
}

export const PURCHASE_TERMS = ["cash", "credit"] as const;
export type PurchaseTerms = (typeof PURCHASE_TERMS)[number];

export const PURCHASE_STATUSES = ["confirmed", "voided"] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

/** A purchased lot at its dollar price; the total is the quantity times the price. */
export type PurchaseLine = { lotId: string; quantity: Quantity; unitPrice: Money };

export function purchaseLineTotal(line: Pick<PurchaseLine, "quantity" | "unitPrice">): Money {
  return line.quantity.times(line.unitPrice);
}

/** A purchase receives each lot into the warehouse it names (D57). */
export function purchasePostings(input: {
  purchaseId: string;
  warehouseId: string;
  date: string;
  lines: readonly Pick<PurchaseLine, "lotId" | "quantity">[];
}): StockPosting[] {
  return input.lines.map(({ lotId, quantity }) =>
    stockPosting({
      location: { warehouseId: input.warehouseId },
      lotId,
      date: input.date,
      kind: "purchase_receipt",
      quantity,
      direction: "in",
      source: { type: "purchase", id: input.purchaseId },
    }),
  );
}
