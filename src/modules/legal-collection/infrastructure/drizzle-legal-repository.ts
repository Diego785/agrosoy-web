import { and, asc, eq, inArray } from "drizzle-orm";
import { campaigns, dueDateExtensions } from "@/modules/campaigns/infrastructure/campaigns.table";
import { charges, lateInterestDecisions } from "@/modules/collections/infrastructure/collections.tables";
import { interestEntries } from "@/modules/collections/infrastructure/drizzle-late-interest-repository";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { Money } from "@/shared/domain/money";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { AgreementRecord, LegalCaseRepository, LegalLookups } from "../application/legal-ports";
import { agreementWindows } from "./agreement-windows";
import {
  agreementInstallments,
  agreementInterestMonths,
  legalCaseCampaigns,
  legalCases,
  legalPastInterest,
  paymentAgreements,
} from "./legal.tables";

export function drizzleLegalCaseRepository(executor: DbExecutor): LegalCaseRepository {
  async function campaignsOf(caseIds: readonly string[]) {
    if (caseIds.length === 0) return new Map<string, string[]>();
    const rows = await executor
      .select({ caseId: legalCaseCampaigns.caseId, campaignId: legalCaseCampaigns.campaignId })
      .from(legalCaseCampaigns)
      .where(inArray(legalCaseCampaigns.caseId, [...caseIds]));
    const byCase = new Map<string, string[]>();
    for (const row of rows) byCase.set(row.caseId, [...(byCase.get(row.caseId) ?? []), row.campaignId]);
    return byCase;
  }

  async function casesWhere(where: ReturnType<typeof eq> | undefined) {
    const rows = await executor
      .select()
      .from(legalCases)
      .where(where)
      .orderBy(asc(legalCases.openedOn), asc(legalCases.createdAt));
    const byCase = await campaignsOf(rows.map((row) => row.id));
    return rows.map((row) => ({
      id: row.id,
      customerId: row.customerId,
      openedOn: row.openedOn,
      fileNumber: row.fileNumber,
      filedOn: row.filedOn,
      lawyer: row.lawyer,
      notes: row.notes,
      closedOn: row.closedOn,
      closeReason: row.closeReason,
      campaignIds: byCase.get(row.id) ?? [],
      createdAt: row.createdAt,
    }));
  }

  return {
    async insert(record, actorId) {
      const [created] = await executor
        .insert(legalCases)
        .values({
          customerId: record.customerId,
          openedOn: record.openedOn,
          fileNumber: record.fileNumber,
          filedOn: record.filedOn,
          lawyer: record.lawyer,
          notes: record.notes,
          createdBy: actorId,
        })
        .returning({ id: legalCases.id });
      await executor
        .insert(legalCaseCampaigns)
        .values(record.campaignIds.map((campaignId) => ({ caseId: created!.id, campaignId })));
      return created!;
    },

    async update(id, details) {
      await executor.update(legalCases).set(details).where(eq(legalCases.id, id));
    },

    async setCampaigns(id, campaignIds) {
      await executor.delete(legalCaseCampaigns).where(eq(legalCaseCampaigns.caseId, id));
      await executor
        .insert(legalCaseCampaigns)
        .values(campaignIds.map((campaignId) => ({ caseId: id, campaignId })));
    },

    async close(id, closedOn, reason) {
      await executor.update(legalCases).set({ closedOn, closeReason: reason }).where(eq(legalCases.id, id));
    },

    async findById(id) {
      const [found] = await casesWhere(eq(legalCases.id, id));
      return found;
    },

    list(customerId) {
      return casesWhere(customerId ? eq(legalCases.customerId, customerId) : undefined);
    },

    async agreements(caseIds) {
      if (caseIds.length === 0) return [];
      const rows = await executor
        .select()
        .from(paymentAgreements)
        .where(inArray(paymentAgreements.caseId, [...caseIds]))
        .orderBy(asc(paymentAgreements.createdAt));
      if (rows.length === 0) return [];
      const installments = await executor
        .select()
        .from(agreementInstallments)
        .where(
          inArray(
            agreementInstallments.agreementId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(asc(agreementInstallments.position));
      const byAgreement = Map.groupBy(installments, (row) => row.agreementId);
      const months = await executor
        .select()
        .from(agreementInterestMonths)
        .where(
          inArray(
            agreementInterestMonths.agreementId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(asc(agreementInterestMonths.month));
      const monthsOf = Map.groupBy(months, (row) => row.agreementId);
      return rows.map((row): AgreementRecord => ({
        id: row.id,
        caseId: row.caseId,
        agreedOn: row.agreedOn,
        capital: Money.parse(row.capitalUsd),
        interest: Money.parse(row.interestUsd),
        interestOwed: Money.parse(row.interestOwedUsd),
        projected: Money.parse(row.projectedUsd),
        interestThrough: row.interestThrough,
        interestReason: row.interestReason,
        months: (monthsOf.get(row.id) ?? []).map((item) => ({
          month: item.month,
          base: Money.parse(item.baseUsd),
          computed: Money.parse(item.computedUsd),
          charged: Money.parse(item.chargedUsd),
        })),
        installments: (byAgreement.get(row.id) ?? []).map((item) => ({
          dueOn: item.dueOn,
          kind: item.kind,
          amount: Money.parse(item.usdAmount),
        })),
        notes: row.notes,
        status: row.status,
        cancelledOn: row.cancelledOn,
        cancelReason: row.cancelReason,
        givenBack: row.givenBackUsd === null ? null : Money.parse(row.givenBackUsd),
        createdAt: row.createdAt,
      }));
    },

    async insertAgreement(caseId, agreement, actorId) {
      const [created] = await executor
        .insert(paymentAgreements)
        .values({
          caseId,
          agreedOn: agreement.agreedOn,
          capitalUsd: agreement.capital.toDecimalString(),
          interestUsd: agreement.interest.toDecimalString(),
          interestOwedUsd: agreement.interestOwed.toDecimalString(),
          projectedUsd: agreement.projected.toDecimalString(),
          interestThrough: agreement.interestThrough,
          interestReason: agreement.interestReason,
          adjustmentChargeIds: [...agreement.adjustmentChargeIds],
          notes: agreement.notes,
          createdBy: actorId,
        })
        .returning({ id: paymentAgreements.id });
      await executor.insert(agreementInstallments).values(
        agreement.installments.map((installment, position) => ({
          agreementId: created!.id,
          position,
          dueOn: installment.dueOn,
          kind: installment.kind,
          usdAmount: installment.amount.toDecimalString(),
        })),
      );
      if (agreement.months.length > 0) {
        await executor.insert(agreementInterestMonths).values(
          agreement.months.map((month) => ({
            agreementId: created!.id,
            month: month.month,
            baseUsd: month.base.toDecimalString(),
            computedUsd: month.computed.toDecimalString(),
            chargedUsd: month.charged.toDecimalString(),
          })),
        );
      }
      return created!;
    },

    async cancelAgreement(id, cancellation, actorId) {
      await executor
        .update(paymentAgreements)
        .set({
          status: "cancelled",
          cancelledOn: cancellation.cancelledOn,
          cancelReason: cancellation.reason,
          cancelledBy: actorId,
          givenBackUsd: cancellation.givenBack.toDecimalString(),
          givenBackChargeIds: [...cancellation.givenBackChargeIds],
        })
        .where(and(eq(paymentAgreements.id, id), eq(paymentAgreements.status, "active")));
    },

    async pastInterest(caseIds) {
      if (caseIds.length === 0) return [];
      const rows = await executor
        .select({
          caseId: legalPastInterest.caseId,
          campaignId: legalPastInterest.campaignId,
          chargeId: legalPastInterest.chargeId,
          chargeStatus: charges.status,
          fromMonth: legalPastInterest.fromMonth,
          toMonth: legalPastInterest.toMonth,
          months: legalPastInterest.months,
          computedUsd: legalPastInterest.computedUsd,
          chargedUsd: legalPastInterest.chargedUsd,
          createdAt: legalPastInterest.createdAt,
        })
        .from(legalPastInterest)
        .innerJoin(charges, eq(charges.id, legalPastInterest.chargeId))
        .where(inArray(legalPastInterest.caseId, [...caseIds]))
        .orderBy(asc(legalPastInterest.createdAt));
      return rows.map((row) => ({
        caseId: row.caseId,
        campaignId: row.campaignId,
        chargeId: row.chargeId,
        chargeVoided: row.chargeStatus === "voided",
        fromMonth: row.fromMonth,
        toMonth: row.toMonth,
        months: row.months,
        computed: Money.parse(row.computedUsd),
        charged: Money.parse(row.chargedUsd),
        createdAt: row.createdAt,
      }));
    },

    async insertPastInterest(rows, actorId) {
      if (rows.length === 0) return;
      await executor.insert(legalPastInterest).values(
        rows.map((row) => ({
          caseId: row.caseId,
          campaignId: row.campaignId,
          chargeId: row.chargeId,
          fromMonth: row.fromMonth,
          toMonth: row.toMonth,
          months: row.months,
          computedUsd: row.computed.toDecimalString(),
          chargedUsd: row.charged.toDecimalString(),
          createdBy: actorId,
        })),
      );
    },

    windows(customerIds) {
      return agreementWindows(executor, customerIds);
    },
  };
}

/** Customers, campaigns and the ledger, as legal collection reads them. */
export function drizzleLegalLookups(executor: DbExecutor): LegalLookups {
  return {
    async customers(ids) {
      if (ids.length === 0) return [];
      return executor
        .select({
          id: customers.id,
          code: customers.code,
          name: customers.name,
          isActive: customers.isActive,
          technicianId: customers.technicianId,
          technicianName: users.name,
        })
        .from(customers)
        .leftJoin(users, eq(users.id, customers.technicianId))
        .where(inArray(customers.id, [...ids]));
    },

    customerOptions() {
      return executor
        .select({
          id: customers.id,
          code: customers.code,
          name: customers.name,
          isActive: customers.isActive,
        })
        .from(customers)
        .orderBy(asc(customers.name));
    },

    campaigns() {
      return executor
        .select({
          id: campaigns.id,
          season: campaigns.season,
          year: campaigns.year,
          startsOn: campaigns.startsOn,
          dueOn: campaigns.dueOn,
          status: campaigns.status,
        })
        .from(campaigns)
        .orderBy(asc(campaigns.startsOn));
    },

    extensions(customerId) {
      return executor
        .select({ campaignId: dueDateExtensions.campaignId, dueOn: dueDateExtensions.dueOn })
        .from(dueDateExtensions)
        .where(eq(dueDateExtensions.customerId, customerId));
    },

    entries(customerId) {
      return interestEntries(executor, { customerId });
    },

    async decidedMonths(customerId) {
      const rows = await executor
        .select({ campaignId: lateInterestDecisions.campaignId, month: lateInterestDecisions.month })
        .from(lateInterestDecisions)
        .where(eq(lateInterestDecisions.customerId, customerId));
      return new Set(rows.map((row) => `${row.campaignId}|${row.month}`));
    },
  };
}
