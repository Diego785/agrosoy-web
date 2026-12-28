import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { campaigns, dueDateExtensions } from "@/modules/campaigns/infrastructure/campaigns.table";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { legalCampaigns } from "@/modules/legal-collection/infrastructure/case-queries";
import { ledgerEntries } from "@/modules/receivables/infrastructure/ledger.tables";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { LateInterestRepository } from "../application/collection-ports";
import { proposalKey, type InterestEntry } from "../domain/interest";
import { INTEREST_CONCEPTS } from "../domain/payment";
import { charges, LATE_INTEREST_KEY, lateInterestDecisions } from "./collections.tables";

/**
 * Ledger entries in the order they happened, interest and discounts on it flagged (D45, D49): every
 * customer's, or one customer's, in one campaign if given.
 */
export async function interestEntries(
  executor: DbExecutor,
  of?: { customerId: string; campaignId?: string },
): Promise<InterestEntry[]> {
  const rows = await executor
    .select({
      id: ledgerEntries.id,
      customerId: ledgerEntries.customerId,
      campaignId: ledgerEntries.campaignId,
      date: ledgerEntries.entryDate,
      kind: ledgerEntries.kind,
      amount: ledgerEntries.amount,
      reversesEntryId: ledgerEntries.reversesEntryId,
      isInterest: sql<boolean>`coalesce(${inArray(charges.concept, [...INTEREST_CONCEPTS])}, false)`,
    })
    .from(ledgerEntries)
    .leftJoin(charges, and(eq(ledgerEntries.sourceType, "charge"), eq(charges.id, ledgerEntries.sourceId)))
    .where(
      of
        ? and(
            eq(ledgerEntries.customerId, of.customerId),
            of.campaignId ? eq(ledgerEntries.campaignId, of.campaignId) : undefined,
          )
        : undefined,
    )
    // Entries written together share their time: debits first, so a payment covers the interest charged
    // along with it (D74).
    .orderBy(
      asc(ledgerEntries.entryDate),
      asc(ledgerEntries.createdAt),
      asc(sql`${ledgerEntries.amount} < 0`),
      asc(ledgerEntries.id),
    );
  return rows.map((row) => ({ ...row, amount: Money.parse(row.amount) }));
}

/** Reads the ledger, campaigns and extensions late-payment interest works from (D38). */
export function drizzleLateInterestRepository(executor: DbExecutor): LateInterestRepository {
  return {
    entries() {
      return interestEntries(executor);
    },

    campaigns() {
      return executor
        .select({ id: campaigns.id, season: campaigns.season, year: campaigns.year, dueOn: campaigns.dueOn })
        .from(campaigns);
    },

    extensions() {
      return executor
        .select({
          customerId: dueDateExtensions.customerId,
          campaignId: dueDateExtensions.campaignId,
          dueOn: dueDateExtensions.dueOn,
        })
        .from(dueDateExtensions);
    },

    async decidedKeys() {
      const rows = await executor
        .select({
          customerId: lateInterestDecisions.customerId,
          campaignId: lateInterestDecisions.campaignId,
          month: lateInterestDecisions.month,
        })
        .from(lateInterestDecisions);
      return new Set(rows.map(proposalKey));
    },

    async legalCampaigns() {
      const rows = await legalCampaigns(executor);
      return new Set(rows.map((row) => `${row.customerId}|${row.campaignId}`));
    },

    async customers(ids) {
      if (ids.length === 0) return [];
      return executor
        .select({ id: customers.id, code: customers.code, name: customers.name })
        .from(customers)
        .where(inArray(customers.id, [...ids]));
    },

    async record(decisions, actorId) {
      if (decisions.length === 0) return;
      await executor
        .insert(lateInterestDecisions)
        .values(
          decisions.map((decision) => ({
            customerId: decision.customerId,
            campaignId: decision.campaignId,
            month: decision.month,
            interestDate: decision.interestDate,
            baseUsd: decision.base.toDecimalString(),
            ratePercent: decision.ratePercent,
            outcome: decision.outcome,
            chargeId: decision.chargeId,
            decidedBy: actorId,
          })),
        )
        .catch((error: unknown) => {
          if (violatedUniqueConstraint(error) === LATE_INTEREST_KEY) {
            throw new DomainError("DUPLICATE", { field: "proposals" });
          }
          throw error;
        });
    },
  };
}
