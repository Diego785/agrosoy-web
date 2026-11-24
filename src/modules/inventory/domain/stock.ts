import { DomainError } from "@/shared/domain/domain-error";
import type { Quantity } from "@/shared/domain/quantity";
import { cleanText } from "@/shared/domain/text";

/** What a lot is called when nobody knows its code, so an opening count never gets stuck. */
export const NO_LOT_CODE = "S/L";

/** A presentation's lot: its printed code and, if known, its expiry (proposal, M3). */
export type LotRecord = {
  presentationId: string;
  code: string;
  /** Upper case without spaces, hyphens, dots or slashes, so "f 22" and "F-22" are the same lot. */
  comparisonCode: string;
  expiresOn: string | null;
};

export function lotRecord(input: {
  presentationId: string;
  code?: string | null;
  expiresOn?: string | null;
}): LotRecord {
  const code = cleanText(input.code ?? "").toUpperCase() || NO_LOT_CODE;
  return {
    presentationId: input.presentationId,
    code,
    comparisonCode: code.replace(/[\s\-./]+/g, ""),
    expiresOn: input.expiresOn || null,
  };
}

export function isExpired(lot: { expiresOn: string | null }, today: string): boolean {
  return lot.expiresOn !== null && lot.expiresOn < today;
}

export const STOCK_MOVEMENT_KINDS = [
  "opening",
  "purchase_receipt",
  "delivery",
  "return",
  "transfer_out",
  "transfer_in",
  "withdrawal",
  "withdrawal_return",
  "count_adjustment",
] as const;
export type StockMovementKind = (typeof STOCK_MOVEMENT_KINDS)[number];

export const STOCK_SOURCE_TYPES = [
  "stock_count",
  "purchase",
  "delivery_note",
  "warehouse_transfer",
  "withdrawal",
] as const;
export type StockSource = { type: (typeof STOCK_SOURCE_TYPES)[number]; id: string };

/** Where stock is: in a warehouse, or held by the technician who took it out (D44). */
export type StockLocation =
  { warehouseId: string; technicianId?: never } | { technicianId: string; warehouseId?: never };

/** Kinds that only bring stock in, and kinds that only take it out; the rest go either way. */
const INBOUND: ReadonlySet<StockMovementKind> = new Set([
  "opening",
  "purchase_receipt",
  "return",
  "transfer_in",
]);
const OUTBOUND: ReadonlySet<StockMovementKind> = new Set(["delivery", "transfer_out"]);

/**
 * A line of the kardex (D6): a signed quantity of a lot at a location, from a document. Withdrawals
 * take stock out of a warehouse and put it under a technician, so they write one of each (D44).
 */
export type StockPosting = {
  location: StockLocation;
  lotId: string;
  /** Business date (ISO, Bolivia time). */
  date: string;
  kind: StockMovementKind;
  /** Positive brings stock in, negative takes it out. */
  quantity: Quantity;
  source: StockSource;
  /** Set on the movements a void writes; they keep the kind of the movement they cancel. */
  reversesMovementId: string | null;
};

export type StockMovement = StockPosting & { id: string };

/** A movement from the document's positive quantity and its direction, which its kind must allow. */
export function stockPosting(
  input: Omit<StockPosting, "quantity" | "reversesMovementId"> & {
    quantity: Quantity;
    direction: "in" | "out";
  },
): StockPosting {
  const { direction, ...posting } = input;
  if (!posting.quantity.isPositive()) throw new DomainError("INVALID_QUANTITY", { reason: "not_positive" });
  if (
    (direction === "in" && OUTBOUND.has(posting.kind)) ||
    (direction === "out" && INBOUND.has(posting.kind))
  ) {
    throw new DomainError("VALIDATION_FAILED", { reason: "direction", kind: posting.kind });
  }
  return {
    ...posting,
    quantity: direction === "out" ? posting.quantity.negate() : posting.quantity,
    reversesMovementId: null,
  };
}

/**
 * The movements that cancel a document's movements, dated the day of the void (D6). Movements already
 * reversed, and the reversals themselves, are left alone, so voiding twice moves nothing.
 */
export function stockReversalsOf(movements: readonly StockMovement[], date: string): StockPosting[] {
  const reversed = new Set(movements.flatMap((movement) => movement.reversesMovementId ?? []));
  return movements
    .filter((movement) => movement.reversesMovementId === null && !reversed.has(movement.id))
    .map((movement) => ({
      location: movement.location,
      lotId: movement.lotId,
      date,
      kind: movement.kind,
      quantity: movement.quantity.negate(),
      source: movement.source,
      reversesMovementId: movement.id,
    }));
}

/**
 * Inventory runs from the day administration sets (D51): a note dated before it never moves stock,
 * because go-live stock comes from each warehouse's first count (D18, D29).
 */
export function movesStock(documentDate: string, startsOn: string | null): boolean {
  return startsOn !== null && documentDate >= startsOn;
}

/** Whole days from one ISO date to another; negative when `to` comes first. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** How close a lot is to expiring: within 30, 60 or 90 days (proposal, section 8), or already expired. */
export type ExpiryStatus = "expired" | "30" | "60" | "90";

export function expiryStatus(expiresOn: string | null, today: string): ExpiryStatus | null {
  if (!expiresOn) return null;
  const days = daysBetween(today, expiresOn);
  if (days < 0) return "expired";
  return days <= 30 ? "30" : days <= 60 ? "60" : days <= 90 ? "90" : null;
}

/** Days ahead the home page warns about a lot expiring; the stock page marks up to 90. */
export const EXPIRY_ALERT_DAYS = 30;

/** A warehouse is short of a presentation when all its lots together hold less than its minimum (D58). */
export function isBelowMinimum(held: Quantity, minimum: Quantity): boolean {
  return held.compare(minimum) < 0;
}
