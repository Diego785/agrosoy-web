import { and, eq, inArray, isNull } from "drizzle-orm";
import type { AgreementWindow } from "@/modules/collections/domain/interest";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { legalCaseCampaigns, legalCases, paymentAgreements } from "./legal.tables";

/**
 * The days each payment agreement was in force, per customer and campaign of its case (D69): what
 * the split of payments, late interest and the technicians' portfolios read. A cancelled agreement
 * keeps its window, so the months it covered stay free of interest.
 */
export async function agreementWindows(
  executor: DbExecutor,
  customerIds?: readonly string[],
): Promise<AgreementWindow[]> {
  if (customerIds?.length === 0) return [];
  return executor
    .select({
      customerId: legalCases.customerId,
      campaignId: legalCaseCampaigns.campaignId,
      from: paymentAgreements.agreedOn,
      until: paymentAgreements.cancelledOn,
      coversThrough: paymentAgreements.interestThrough,
    })
    .from(paymentAgreements)
    .innerJoin(legalCases, eq(legalCases.id, paymentAgreements.caseId))
    .innerJoin(legalCaseCampaigns, eq(legalCaseCampaigns.caseId, legalCases.id))
    .where(customerIds ? inArray(legalCases.customerId, [...customerIds]) : undefined);
}

/** Whether the customer's campaign is in an open legal case, which lets it take legal fees once closed. */
export async function inOpenLegalCase(
  executor: DbExecutor,
  customerId: string,
  campaignId: string,
): Promise<boolean> {
  const rows = await executor
    .select({ id: legalCases.id })
    .from(legalCases)
    .innerJoin(legalCaseCampaigns, eq(legalCaseCampaigns.caseId, legalCases.id))
    .where(
      and(
        eq(legalCases.customerId, customerId),
        eq(legalCaseCampaigns.campaignId, campaignId),
        isNull(legalCases.closedOn),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
