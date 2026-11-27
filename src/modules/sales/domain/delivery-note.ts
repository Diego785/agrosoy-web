import { DomainError } from "@/shared/domain/domain-error";
import type { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import type { UnitPrice } from "@/shared/domain/unit-price";

export const PAYMENT_TERMS = ["cash", "credit"] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];

/** Free-of-charge lines take stock but create no debt (domain model, M5). */
export const FREE_REASONS = ["bonus", "sample"] as const;
export type FreeReason = (typeof FREE_REASONS)[number];

export type NoteLine = {
  presentationId: string;
  quantity: Quantity;
  unitPrice: UnitPrice;
  freeOfCharge: FreeReason | null;
  /** The lot it takes; required to confirm once inventory runs (D54). */
  lotId: string | null;
};

export type DraftNote = {
  noteDate: string;
  customerId: string;
  propertyId: string | null;
  campaignId: string;
  technicianId: string | null;
  paymentTerms: PaymentTerms;
  /** Null on a credit note whose rate is only agreed when the customer pays (D35). */
  exchangeRate: ExchangeRate | null;
  receiver: { name: string; documentId: string | null; relationship: string | null };
  handedOverById: string | null;
  carrier: Carrier;
  observations: string | null;
  taxInvoiceNumber: string | null;
  /**
   * Where the product comes from once inventory runs (D54): a warehouse, or what the note's
   * technician took out with a withdrawal (D44). A return says the warehouse it goes back to.
   */
  warehouseId: string | null;
  fromTechnician: boolean;
  lines: NoteLine[];
};

export type Carrier = { name: string | null; vehicle: string | null; documentId: string | null };

export function noteLine(input: {
  presentationId: string;
  quantity: Quantity;
  unitPrice: UnitPrice;
  freeOfCharge: FreeReason | null;
  lotId?: string | null;
}): NoteLine {
  const line = { ...input, lotId: input.lotId ?? null };
  if (!input.quantity.isPositive()) {
    throw new DomainError("INVALID_QUANTITY", { reason: "not_positive" });
  }
  // A free line keeps its unit price as its commercial value (D41); `lineTotal` never charges it.
  if (input.freeOfCharge) {
    if (input.unitPrice.isNegative()) throw new DomainError("INVALID_AMOUNT", { reason: "negative" });
    return line;
  }
  // A zero price without a reason is how the spreadsheet hid gifts ("SV"); the note must say why.
  if (!input.unitPrice.isPositive()) throw new DomainError("INVALID_AMOUNT", { reason: "price_required" });
  return line;
}

export function lineTotal(line: Pick<NoteLine, "quantity" | "unitPrice" | "freeOfCharge">): Money {
  return line.freeOfCharge ? Money.zero() : line.quantity.times(line.unitPrice);
}

/** What a free line would have cost: quantity × its unit price; null for a charged or valueless line (D41). */
export function commercialValue(
  line: Pick<NoteLine, "quantity" | "unitPrice" | "freeOfCharge">,
): Money | null {
  if (!line.freeOfCharge || !line.unitPrice.isPositive()) return null;
  return line.quantity.times(line.unitPrice);
}

export function noteTotal(lines: readonly NoteLine[]): Money {
  return Money.sum(lines.map(lineTotal));
}

export function draftNote(input: DraftNote): DraftNote {
  if (input.lines.length === 0) {
    throw new DomainError("VALIDATION_FAILED", { fieldErrors: { lines: ["no_lines"] } });
  }
  return input;
}

/**
 * A sale brought in from a spreadsheet (M12): already confirmed, with the sheet's number (which
 * may repeat) and its lines as written, a zero price included, since nothing says why.
 */
export type ImportedNote = {
  importBatchId: string;
  sheetNumber: number | null;
  noteDate: string;
  customerId: string;
  campaignId: string;
  /** The customer's technician when the sales are passed: the sheet is one technician's (D43). */
  technicianId: string | null;
  /** Null where the sheet left it blank: it is agreed when the customer pays (D35). */
  exchangeRate: ExchangeRate | null;
  receiverName: string;
  observations: string | null;
  lines: { presentationId: string; quantity: Quantity; unitPrice: UnitPrice; total: Money }[];
};
