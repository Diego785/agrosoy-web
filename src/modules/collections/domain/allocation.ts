import { Money } from "@/shared/domain/money";

/** What a customer owes in one campaign, from the ledger. */
export type CampaignBalance = { campaignId: string; startsOn: string; balance: Money };

/** Where administration applies a payment (domain model, M6); debt in legal collection fills its own order (D74). */
export type AllocationTarget =
  | { kind: "oldest_debt" }
  | { kind: "campaign"; campaignId: string }
  | { kind: "note"; noteId: string; campaignId: string };

/** One credit entry of a payment, in US dollars. */
export type Allocation = { campaignId: string; noteId: string | null; amount: Money };

/**
 * Splits a payment into credits per campaign. "Oldest debt" pays campaigns in order of their start
 * until each is settled; whatever is left (an overpayment) stays as a credit in favor in
 * `fallbackCampaignId`, the campaign of the payment date.
 */
export function allocate(
  usdAmount: Money,
  target: AllocationTarget,
  balances: readonly CampaignBalance[],
  fallbackCampaignId: string,
): Allocation[] {
  if (target.kind === "campaign") return [{ campaignId: target.campaignId, noteId: null, amount: usdAmount }];
  if (target.kind === "note")
    return [{ campaignId: target.campaignId, noteId: target.noteId, amount: usdAmount }];

  const owing = balances
    .filter((campaign) => campaign.balance.isPositive())
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn));
  return allocateInOrder(usdAmount, owing, fallbackCampaignId);
}

/**
 * Fills the debts in the order given, one campaign's piece after another; a campaign that comes up
 * twice (its capital, later its interest) gets a single credit. Whatever is left stays in favor in
 * `fallbackCampaignId`. A customer with a payment agreement pays its capital before its interest (D74).
 */
export function allocateInOrder(
  usdAmount: Money,
  owing: readonly { campaignId: string; balance: Money }[],
  fallbackCampaignId: string,
): Allocation[] {
  const allocations: Allocation[] = [];
  const credit = (campaignId: string, amount: Money) => {
    const existing = allocations.find((allocation) => allocation.campaignId === campaignId);
    if (existing) existing.amount = existing.amount.add(amount);
    else allocations.push({ campaignId, noteId: null, amount });
  };
  let remaining = usdAmount;
  for (const campaign of owing) {
    if (!remaining.isPositive()) break;
    if (!campaign.balance.isPositive()) continue;
    const amount = remaining.compare(campaign.balance) <= 0 ? remaining : campaign.balance;
    credit(campaign.campaignId, amount);
    remaining = remaining.subtract(amount);
  }
  if (remaining.isPositive()) credit(fallbackCampaignId, remaining);
  return allocations;
}

export function allocatedTotal(allocations: readonly Allocation[]): Money {
  return Money.sum(allocations.map((allocation) => allocation.amount));
}
