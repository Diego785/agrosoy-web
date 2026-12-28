import type { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import type { LedgerKind } from "./ledger";

/** A standing ledger entry with what it takes to value the debt in bolivianos (D73). */
export type RatedEntry = {
  campaignId: string;
  kind: LedgerKind;
  /** Debits positive, credits negative. */
  amount: Money;
  /** Interest charged (D38), or a discount on it (D49). */
  isInterest: boolean;
  /** The note behind the entry, if any. */
  noteId: string | null;
  /** The note administration applied a payment to (D20). */
  paidNoteId: string | null;
  /** The document's own rate; null for charges, opening balances and notes without one yet. */
  rate: ExchangeRate | null;
};

export type BolivianBalance = {
  balance: Money;
  /** Whether part of the debt has no rate of its own and took the rate in force. */
  usesRateInForce: boolean;
};

type Debt = Pick<RatedEntry, "noteId" | "isInterest" | "rate"> & { left: Money };

/**
 * What a customer owes, in bolivianos (D73): what is left of each debt at its own document's rate,
 * and at the rate in force when it has none. Adding up deliveries and payments at their own rates
 * instead would leave bolivianos owed, or in favor, after a debt was paid in full in dollars.
 *
 * Credits settle debts as everywhere else: a payment goes to the note administration chose, then to
 * interest (D45), then to the oldest debt; a return or a transfer, to debts at its own rate first; a
 * discount, to what it discounts (D49). What is left over lowers the oldest debt of any campaign, so
 * the debts add up to the balance in dollars. Null when nothing is owed, or when a debt has no rate
 * and none is in force.
 */
export function bolivianBalance(
  entries: readonly RatedEntry[],
  rateInForce: ExchangeRate | null,
): BolivianBalance | null {
  const all: Debt[] = [];
  let inFavor = Money.zero();
  for (const group of Map.groupBy(entries, (entry) => entry.campaignId).values()) {
    const debts: Debt[] = [];
    for (const entry of group) {
      if (entry.amount.isPositive()) {
        const debt = { ...entry, left: entry.amount };
        debts.push(debt);
        all.push(debt);
      } else {
        inFavor = inFavor.add(settle(debtsInOrder(entry, debts), entry.amount.negate()));
      }
    }
  }
  settle(all, inFavor);

  const owed = all.filter((debt) => debt.left.isPositive());
  if (owed.length === 0) return null;
  let balance = Money.zero("BOB");
  for (const debt of owed) {
    const rate = debt.rate ?? rateInForce;
    if (!rate) return null;
    balance = balance.add(rate.toBob(debt.left));
  }
  return { balance, usesRateInForce: owed.some((debt) => !debt.rate) };
}

function debtsInOrder(credit: RatedEntry, debts: readonly Debt[]): Debt[] {
  const first = (matches: (debt: Debt) => boolean) => [
    ...debts.filter(matches),
    ...debts.filter((debt) => !matches(debt)),
  ];
  if (credit.kind === "payment") {
    const byInterest = first((debt) => debt.isInterest);
    const chosen = byInterest.filter(
      (debt) => credit.paidNoteId !== null && debt.noteId === credit.paidNoteId,
    );
    return [...chosen, ...byInterest.filter((debt) => !chosen.includes(debt))];
  }
  if (credit.kind === "charge") return first((debt) => debt.isInterest === credit.isInterest);
  return first((debt) => !debt.isInterest && credit.rate !== null && Boolean(debt.rate?.equals(credit.rate)));
}

/** Pays the debts in order and returns what is left of the credit. */
function settle(debts: readonly Debt[], credit: Money): Money {
  let left = credit;
  for (const debt of debts) {
    if (!left.isPositive()) break;
    const covered = left.compare(debt.left) < 0 ? left : debt.left;
    debt.left = debt.left.subtract(covered);
    left = left.subtract(covered);
  }
  return left;
}
