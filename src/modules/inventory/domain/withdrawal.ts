import { Quantity } from "@/shared/domain/quantity";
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

/**
 * What a technician holds of each lot, and since when: the day its balance last rose from zero, so
 * product covered by notes and taken out again counts from the new withdrawal (D44). Movements come
 * oldest first; lots back at zero are left out.
 */
export function heldSince(
  movements: readonly { lotId: string; date: string; quantity: Quantity }[],
): Map<string, { quantity: Quantity; since: string }> {
  const held = new Map<string, { quantity: Quantity; since: string }>();
  for (const movement of movements) {
    const before = held.get(movement.lotId);
    const quantity = (before?.quantity ?? Quantity.zero()).add(movement.quantity);
    if (quantity.isZero()) held.delete(movement.lotId);
    else held.set(movement.lotId, { quantity, since: before?.since ?? movement.date });
  }
  return held;
}
