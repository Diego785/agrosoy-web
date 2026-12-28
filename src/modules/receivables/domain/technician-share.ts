import { Money } from "@/shared/domain/money";
import type { LedgerKind } from "./ledger";

/** A standing ledger entry with what it takes to know whose sale it belongs to (D46). */
export type ShareEntry = {
  id: string;
  customerId: string;
  campaignId: string;
  date: string;
  kind: LedgerKind;
  /** Debits positive, credits negative. */
  amount: Money;
  /** Interest charged (D38), or a discount on it (D49): payments cover it before capital (D45). */
  isInterest: boolean;
  /** The note behind the entry, if any: a delivery, a return or a campaign transfer. */
  noteId: string | null;
  /** That note's technician. */
  noteTechnicianId: string | null;
  /** A payment applied by administration to one note (D20). */
  paidNoteId: string | null;
};

/**
 * A piece of an entry that belongs to one technician; null is a customer without one, or the legal
 * department when `isLegal`.
 */
export type SharedEntry<T extends ShareEntry = ShareEntry> = T & {
  technicianId: string | null;
  isLegal: boolean;
  /** The campaign went to legal collection: what the technician had left there passed to it (D74). */
  wentToLegal: boolean;
};

type Debt<T> = { technicianId: string | null; entry: T; left: Money };

/**
 * Splits each customer's debt among the technicians who sold it (D46): a delivery and its returns
 * and transfers belong to the note's technician; charges and opening balances to the customer's
 * technician of today. A payment goes to the note administration chose, then to interest (D45),
 * then to the oldest debt. What is left over is the customer's money in favor, under today's
 * technician. Entries come in the order they happened, voids already left out.
 *
 * The day a campaign goes to legal collection, what each technician had left in it passes to the
 * legal department as a transfer, on the dates of the debts it takes, and so does everything after:
 * the technician keeps what they sold and what was collected until then (D74).
 */
export function shareByTechnician<T extends ShareEntry>(
  entries: readonly T[],
  currentTechnicianOf: (customerId: string) => string | null,
  legalSince: (customerId: string, campaignId: string) => string | undefined = () => undefined,
): SharedEntry<T>[] {
  const shared: SharedEntry<T>[] = [];
  const groups = Map.groupBy(entries, (entry) => `${entry.customerId}|${entry.campaignId}`);

  for (const group of groups.values()) {
    const { customerId, campaignId } = group[0]!;
    const current = currentTechnicianOf(customerId);
    const since = legalSince(customerId, campaignId);
    const wentToLegal = since !== undefined;
    const debts: Debt<T>[] = [];
    const inFavor = new Map<string | null, { entry: T; amount: Money }>();
    const own = (entry: T, technicianId: string | null) =>
      shared.push({ ...entry, technicianId, isLegal: false, wentToLegal });
    const legal = (entry: T) => shared.push({ ...entry, technicianId: null, isLegal: true, wentToLegal });
    const handOver = (entry: T, amount: Money, technicianId: string | null) => {
      own({ ...entry, kind: "campaign_transfer_out", amount: amount.negate() }, technicianId);
      legal({ ...entry, kind: "campaign_transfer_in", amount });
    };
    const handOverAll = () => {
      for (const debt of debts) {
        if (debt.left.isPositive()) handOver(debt.entry, debt.left, debt.technicianId);
      }
      for (const [technicianId, { entry, amount }] of inFavor) handOver(entry, amount.negate(), technicianId);
    };

    let handedOver = !wentToLegal;
    for (const entry of group) {
      const technicianId = entry.noteId ? entry.noteTechnicianId : current;
      if (since !== undefined && entry.date >= since) {
        if (!handedOver) handOverAll();
        handedOver = true;
        if (entry.noteId) {
          // The note is still the technician's sale; what it leaves owing isn't.
          own(entry, technicianId);
          handOver(entry, entry.amount, technicianId);
        } else {
          legal(entry);
        }
        continue;
      }
      if (entry.amount.isPositive()) {
        debts.push({ technicianId, entry, left: entry.amount });
        own(entry, technicianId);
        continue;
      }
      // A credit: settle debts in the order that applies to it, each piece under the debt's owner.
      // A discount on interest lowers interest; any other credit but a payment, capital (D49).
      let left = entry.amount.negate();
      const order =
        entry.kind === "payment"
          ? [
              ...debts.filter((debt) => entry.paidNoteId !== null && debt.entry.noteId === entry.paidNoteId),
              ...debts.filter((debt) => debt.entry.isInterest),
              ...debts.filter((debt) => !debt.entry.isInterest),
            ]
          : [
              ...debts.filter(
                (debt) => debt.entry.isInterest === entry.isInterest && debt.technicianId === technicianId,
              ),
              ...debts.filter(
                (debt) => debt.entry.isInterest === entry.isInterest && debt.technicianId !== technicianId,
              ),
            ];
      const pieces = new Map<string | null, Money>();
      for (const debt of order) {
        if (!left.isPositive()) break;
        if (!debt.left.isPositive()) continue;
        const piece = left.compare(debt.left) < 0 ? left : debt.left;
        debt.left = debt.left.subtract(piece);
        left = left.subtract(piece);
        pieces.set(debt.technicianId, (pieces.get(debt.technicianId) ?? Money.zero()).add(piece));
      }
      if (left.isPositive()) {
        const owner = entry.kind === "payment" ? current : technicianId;
        pieces.set(owner, (pieces.get(owner) ?? Money.zero()).add(left));
        inFavor.set(owner, { entry, amount: (inFavor.get(owner)?.amount ?? Money.zero()).add(left) });
      }
      for (const [owner, piece] of pieces) own({ ...entry, amount: piece.negate() }, owner);
    }
    if (!handedOver) handOverAll();
  }
  return shared;
}
