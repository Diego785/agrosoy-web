import { Quantity } from "@/shared/domain/quantity";
import { stockPosting, type StockPosting } from "./stock";

/**
 * A physical count (proposal, section 7): administration opens it, the keeper enters what is there
 * without seeing the system's figures and finishes it, and administration approves the differences
 * with a reason, or sends it back to be counted again.
 */
export const COUNT_STATUSES = ["open", "submitted", "approved", "cancelled"] as const;
export type CountStatus = (typeof COUNT_STATUSES)[number];

/** A lot in a count: what the keeper found (null when they didn't count it) and what the system held. */
export type CountLine = { lotId: string; counted: Quantity | null; system: Quantity | null };

/**
 * Counted minus held, per lot, leaving out the ones that match. A lot the system held but nobody
 * counted counts as none; one counted but unknown to the system was held as none.
 */
export function countDifferences(lines: readonly CountLine[]): { lotId: string; difference: Quantity }[] {
  return lines
    .map((line) => ({
      lotId: line.lotId,
      difference: (line.counted ?? Quantity.zero()).subtract(line.system ?? Quantity.zero()),
    }))
    .filter((line) => !line.difference.isZero());
}

/**
 * The movements an approved count writes. A warehouse's first approved count is its opening stock
 * (D51): what it found is `opening`; any other difference is a `count_adjustment`.
 */
export function countPostings(input: {
  countId: string;
  warehouseId: string;
  date: string;
  isOpening: boolean;
  differences: readonly { lotId: string; difference: Quantity }[];
}): StockPosting[] {
  return input.differences.map(({ lotId, difference }) =>
    stockPosting({
      location: { warehouseId: input.warehouseId },
      lotId,
      date: input.date,
      kind: input.isOpening && difference.isPositive() ? "opening" : "count_adjustment",
      quantity: difference.isNegative() ? difference.negate() : difference,
      direction: difference.isNegative() ? "out" : "in",
      source: { type: "stock_count", id: input.countId },
    }),
  );
}
