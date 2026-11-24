import type { Quantity } from "@/shared/domain/quantity";
import { stockPosting, type StockPosting } from "./stock";

/**
 * A withdrawal (D44): product a technician takes out of a warehouse without a note, held under their
 * name until notes cover it; or, going back, what they bring back unsold. The warehouse's keeper
 * confirms each one; until then it stays marked.
 */
export const WITHDRAWAL_DIRECTIONS = ["out", "back"] as const;
export type WithdrawalDirection = (typeof WITHDRAWAL_DIRECTIONS)[number];

export const WITHDRAWAL_STATUSES = ["recorded", "confirmed", "voided"] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

/**
 * The movements a withdrawal writes: each lot leaves the warehouse and goes to the technician, or the
 * other way round when it comes back.
 */
export function withdrawalPostings(input: {
  withdrawalId: string;
  direction: WithdrawalDirection;
  warehouseId: string;
  technicianId: string;
  date: string;
  lines: readonly { lotId: string; quantity: Quantity }[];
}): StockPosting[] {
  const kind = input.direction === "out" ? "withdrawal" : "withdrawal_return";
  const source = { type: "withdrawal" as const, id: input.withdrawalId };
  return input.lines.flatMap(({ lotId, quantity }) => [
    stockPosting({
      location: { warehouseId: input.warehouseId },
      lotId,
      date: input.date,
      kind,
      quantity,
      direction: input.direction === "out" ? "out" : "in",
      source,
    }),
    stockPosting({
      location: { technicianId: input.technicianId },
      lotId,
      date: input.date,
      kind,
      quantity,
      direction: input.direction === "out" ? "in" : "out",
      source,
    }),
  ]);
}
