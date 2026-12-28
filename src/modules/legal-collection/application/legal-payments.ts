import type { LegalDebt, LegalPayments } from "@/modules/collections/application/collection-ports";
import { chargeRunningInterest } from "./legal-interest";
import { openCaseOf, summarize, type LegalDeps, type ReadDeps } from "./legal-ledger";

/** What a customer owes in legal collection, as the payment form and the payment use case see it (D74). */
export async function legalDebtOf(deps: ReadDeps, customerId: string): Promise<LegalDebt | null> {
  const file = await openCaseOf(deps, customerId);
  if (!file) return null;
  const summary = summarize(file, deps.today());
  return {
    caseId: summary.id,
    openedOn: summary.openedOn,
    exchangeRate: summary.exchangeRate,
    campaignIds: summary.campaigns.map((campaign) => campaign.id),
    capitalUsd: summary.capitalUsd,
    interestUsd: summary.interestUsd,
    totalUsd: summary.totalUsd,
    totalBob: summary.totalBob,
    hasAgreement: summary.status === "agreement",
  };
}

/** Legal collection behind the payments' port: a payment charges the interest that ran up to its day. */
export function legalPayments(deps: LegalDeps): LegalPayments {
  return {
    debtOf: (customerId) => legalDebtOf(deps, customerId),
    async chargeInterest(customerId, day, campaignIds, actorId) {
      const file = await openCaseOf(deps, customerId);
      if (file) await chargeRunningInterest(deps, file, day, campaignIds, actorId);
    },
  };
}
