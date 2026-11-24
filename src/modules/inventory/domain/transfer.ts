import { Quantity } from "@/shared/domain/quantity";
import { daysBetween, stockPosting, type StockPosting } from "./stock";

/**
 * A warehouse transfer (proposal, section 7): the origin ships, and the product is in transit until
 * the destination receives it and says what arrived. Not a campaign transfer, which moves no stock
 * (scope change v1.1).
 */
export const TRANSFER_STATUSES = ["in_transit", "received", "voided"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Days in transit after which a transfer is flagged for administration (proposal, section 7). */
export const TRANSFER_ALERT_DAYS = 3;

export function isOverdue(transfer: { status: TransferStatus; shippedOn: string }, today: string): boolean {
  return transfer.status === "in_transit" && daysBetween(transfer.shippedOn, today) > TRANSFER_ALERT_DAYS;
}

type Line = { lotId: string; quantity: Quantity };

/** Shipping takes each lot out of the origin; it shows as in transit until received. */
export function shipmentPostings(input: {
  transferId: string;
  warehouseId: string;
  date: string;
  lines: readonly Line[];
}): StockPosting[] {
  return input.lines.map(({ lotId, quantity }) =>
    stockPosting({
      location: { warehouseId: input.warehouseId },
      lotId,
      date: input.date,
      kind: "transfer_out",
      quantity,
      direction: "out",
      source: { type: "warehouse_transfer", id: input.transferId },
    }),
  );
}

/** Receiving brings into the destination what arrived of each lot; what didn't arrive is a difference. */
export function receiptPostings(input: {
  transferId: string;
  warehouseId: string;
  date: string;
  lines: readonly Line[];
}): StockPosting[] {
  return input.lines
    .filter(({ quantity }) => quantity.isPositive())
    .map(({ lotId, quantity }) =>
      stockPosting({
        location: { warehouseId: input.warehouseId },
        lotId,
        date: input.date,
        kind: "transfer_in",
        quantity,
        direction: "in",
        source: { type: "warehouse_transfer", id: input.transferId },
      }),
    );
}

/** Shipped minus received; zero when everything arrived. */
export function missing(shipped: Quantity, received: Quantity | null): Quantity {
  return received === null ? Quantity.zero() : shipped.subtract(received);
}
