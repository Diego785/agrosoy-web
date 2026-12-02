import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import type { DraftNote, FreeReason } from "./delivery-note";

export const NOTE_TYPES = ["delivery", "return", "campaign_transfer"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

/**
 * Returns and campaign transfers act on lines a customer received in one campaign, from any of its
 * confirmed deliveries or transfers into it (D25). Each line can be returned or moved to another
 * campaign only up to what is left of it, at its own price.
 */
export type OriginalLine = {
  id: string;
  presentationId: string;
  quantity: Quantity;
  unitPrice: UnitPrice;
  freeOfCharge: FreeReason | null;
  /** The lot it took, if it took stock (D54); a return brings it back to that lot. */
  lotId: string | null;
  /** Already returned or transferred by confirmed follow-up notes. */
  settled: Quantity;
};

export type FollowUpLine = {
  originalLineId: string;
  presentationId: string;
  quantity: Quantity;
  /** Returns: the original price. Transfers: the price in the new campaign. */
  unitPrice: UnitPrice;
  freeOfCharge: FreeReason | null;
  /** What the line is worth at its unit price. */
  total: Money;
  /** Transfers: what the line was worth at the original price, credited in the old campaign. */
  originalTotal: Money;
  /** The lot of the line it gives back or moves. */
  lotId: string | null;
};

export function remaining(line: OriginalLine): Quantity {
  return line.quantity.subtract(line.settled);
}

type Requested = { originalLineId: string; quantity: Quantity };

/** Checks every requested quantity against what is left of its line; lines with zero are skipped. */
function chosenLines(original: readonly OriginalLine[], requested: readonly Requested[]) {
  const byId = new Map(original.map((line) => [line.id, line]));
  const fieldErrors: Record<string, string[]> = {};
  const chosen: { line: OriginalLine; quantity: Quantity }[] = [];
  requested.forEach((request, index) => {
    const line = byId.get(request.originalLineId);
    if (!line) {
      fieldErrors[`lines.${index}.quantity`] = ["not_consigned"];
      return;
    }
    if (request.quantity.isZero()) return;
    if (request.quantity.compare(remaining(line)) > 0) {
      fieldErrors[`lines.${index}.quantity`] = ["exceeds_remaining"];
      return;
    }
    chosen.push({ line, quantity: request.quantity });
  });
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  if (chosen.length === 0)
    throw new DomainError("VALIDATION_FAILED", { fieldErrors: { lines: ["no_lines"] } });
  return chosen;
}

/** A return credits each line at the price it was delivered for; free lines credit nothing. */
export function returnLines(
  original: readonly OriginalLine[],
  requested: readonly Requested[],
): FollowUpLine[] {
  return chosenLines(original, requested).map(({ line, quantity }) => {
    const total = line.freeOfCharge ? Money.zero() : quantity.times(line.unitPrice);
    return {
      originalLineId: line.id,
      presentationId: line.presentationId,
      quantity,
      unitPrice: line.unitPrice,
      freeOfCharge: line.freeOfCharge,
      total,
      originalTotal: total,
      lotId: line.lotId,
    };
  });
}

/**
 * A transfer moves product the customer still holds to a new campaign: credited at the old price
 * in the old campaign, charged at the new price in the new one. Free products owe nothing, so
 * there is nothing to move.
 */
export function transferLines(
  original: readonly OriginalLine[],
  requested: readonly (Requested & { unitPrice: UnitPrice })[],
): FollowUpLine[] {
  const prices = new Map(requested.map((request) => [request.originalLineId, request.unitPrice]));
  return chosenLines(original, requested).map(({ line, quantity }) => {
    if (line.freeOfCharge) {
      throw new DomainError("VALIDATION_FAILED", { fieldErrors: { lines: ["free_not_transferable"] } });
    }
    const unitPrice = prices.get(line.id) ?? UnitPrice.zero();
    if (!unitPrice.isPositive()) throw new DomainError("INVALID_AMOUNT", { reason: "price_required" });
    return {
      originalLineId: line.id,
      presentationId: line.presentationId,
      quantity,
      unitPrice,
      freeOfCharge: null,
      total: quantity.times(unitPrice),
      originalTotal: quantity.times(line.unitPrice),
      lotId: line.lotId,
    };
  });
}

/**
 * A return or a campaign transfer, saved already confirmed. A return stays in the campaign its lines
 * come from; a transfer moves to the campaign of its own date. Its lines say which deliveries it
 * draws from (D25).
 */
export type FollowUpNote = Omit<DraftNote, "lines" | "taxInvoiceNumber"> & {
  type: Exclude<NoteType, "delivery">;
  lines: FollowUpLine[];
};

/** What the sources of a follow-up share, so its header can say it once; null when they differ. */
export function shared<T>(values: readonly T[]): T | null {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : null;
}
