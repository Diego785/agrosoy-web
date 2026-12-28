import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AgreementWindow } from "@/modules/collections/domain/interest";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { legalCaseCampaigns, legalCases, paymentAgreements } from "./legal.tables";

// What other modules read of legal collection, without going through its cases.

/**
 * The days each payment agreement was in force, per customer and campaign of its case (D74): what
 * splits payments between capital and interest. A cancelled agreement keeps its window.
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
    })
    .from(paymentAgreements)
    .innerJoin(legalCases, eq(legalCases.id, paymentAgreements.caseId))
    .innerJoin(legalCaseCampaigns, eq(legalCaseCampaigns.caseId, legalCases.id))
    .where(customerIds ? inArray(legalCases.customerId, [...customerIds]) : undefined);
}

/** A customer's campaign in the hands of the legal department: since when, and at what rate. */
export type LegalCampaignRow = {
  customerId: string;
  campaignId: string;
  openedOn: string;
  exchangeRate: string;
};

/**
 * Every campaign that went to legal collection, in closed cases too: once there it is no longer the
 * technician's (D74). One that went twice counts from the first time, at the rate of the last.
 */
export async function legalCampaigns(
  executor: DbExecutor,
  customerIds?: readonly string[],
): Promise<LegalCampaignRow[]> {
  if (customerIds?.length === 0) return [];
  const rows = await executor
    .select({
      customerId: legalCases.customerId,
      campaignId: legalCaseCampaigns.campaignId,
      openedOn: legalCases.openedOn,
      exchangeRate: legalCases.exchangeRate,
    })
    .from(legalCases)
    .innerJoin(legalCaseCampaigns, eq(legalCaseCampaigns.caseId, legalCases.id))
    .where(customerIds ? inArray(legalCases.customerId, [...customerIds]) : undefined)
    .orderBy(asc(legalCases.openedOn), asc(legalCases.createdAt));
  const byCampaign = new Map<string, LegalCampaignRow>();
  for (const row of rows) {
    const key = `${row.customerId}|${row.campaignId}`;
    byCampaign.set(key, { ...row, openedOn: byCampaign.get(key)?.openedOn ?? row.openedOn });
  }
  return [...byCampaign.values()];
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
