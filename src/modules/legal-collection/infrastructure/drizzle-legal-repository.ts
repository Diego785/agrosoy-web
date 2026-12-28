import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import { campaigns, dueDateExtensions } from "@/modules/campaigns/infrastructure/campaigns.table";
import {
  charges,
  lateInterestDecisions,
  payments,
} from "@/modules/collections/infrastructure/collections.tables";
import { drizzleDailyRateRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { interestEntries } from "@/modules/collections/infrastructure/drizzle-late-interest-repository";
import { customers } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { ledgerEntries } from "@/modules/receivables/infrastructure/ledger.tables";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type {
  AgreementRecord,
  CaseCampaignRecord,
  LegalCaseRepository,
  LegalLookups,
} from "../application/legal-ports";
import { agreementWindows } from "./case-queries";
import {
  agreementInstallments,
  agreementInterestPeriods,
  legalCaseCampaigns,
  legalCases,
  legalInterest,
  paymentAgreements,
} from "./legal.tables";

export function drizzleLegalCaseRepository(executor: DbExecutor): LegalCaseRepository {
  async function campaignsOf(caseIds: readonly string[]) {
    if (caseIds.length === 0) return new Map<string, CaseCampaignRecord[]>();
    const rows = await executor
      .select()
      .from(legalCaseCampaigns)
      .where(inArray(legalCaseCampaigns.caseId, [...caseIds]));
    return new Map(
      [...Map.groupBy(rows, (row) => row.caseId)].map(([caseId, own]) => [
        caseId,
        own.map(({ campaignId, interestFrom, interestUntil }) => ({
          campaignId,
          interestFrom,
          interestUntil,
        })),
      ]),
    );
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
      ratePercent: row.ratePercent,
      exchangeRate: ExchangeRate.parse(row.exchangeRate),
      stage: row.stage,
      fileNumber: row.fileNumber,
      filedOn: row.filedOn,
      lawyer: row.lawyer,
      notes: row.notes,
      closedOn: row.closedOn,
      closeReason: row.closeReason,
      campaigns: byCase.get(row.id) ?? [],
      createdAt: row.createdAt,
    }));
  }

  const campaignOfCase = (id: string, campaignId: string) =>
    and(eq(legalCaseCampaigns.caseId, id), eq(legalCaseCampaigns.campaignId, campaignId));

  return {
    async insert(record, actorId) {
      const [created] = await executor
        .insert(legalCases)
        .values({
          customerId: record.customerId,
          openedOn: record.openedOn,
          ratePercent: record.ratePercent,
          exchangeRate: record.exchangeRate.toDecimalString(),
          stage: record.stage,
          fileNumber: record.fileNumber,
          filedOn: record.filedOn,
          lawyer: record.lawyer,
          notes: record.notes,
          createdBy: actorId,
        })
        .returning({ id: legalCases.id });
      await this.addCampaigns(created!.id, record.campaigns);
      return created!;
    },

    async update(id, { exchangeRate, ...details }) {
      await executor
        .update(legalCases)
        .set({ ...details, exchangeRate: exchangeRate.toDecimalString() })
        .where(eq(legalCases.id, id));
    },

    async addCampaigns(id, added) {
      await executor
        .insert(legalCaseCampaigns)
        .values(added.map((campaign) => ({ caseId: id, ...campaign })));
    },

    async removeCampaign(id, campaignId) {
      await executor.delete(legalCaseCampaigns).where(campaignOfCase(id, campaignId));
    },

    async setInterestDays(id, campaignId, days) {
      await executor.update(legalCaseCampaigns).set(days).where(campaignOfCase(id, campaignId));
    },

    async close(id, closedOn, reason) {
      await executor.update(legalCases).set({ closedOn, closeReason: reason }).where(eq(legalCases.id, id));
    },

    async remove(id) {
      // Only voided interest can be left in it: the charges stay, voided, and so does the audit log.
      await executor.delete(legalInterest).where(eq(legalInterest.caseId, id));
      await executor.delete(legalCases).where(eq(legalCases.id, id));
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
      const periods = await executor
        .select()
        .from(agreementInterestPeriods)
        .where(
          inArray(
            agreementInterestPeriods.agreementId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(asc(agreementInterestPeriods.position));
      const periodsOf = Map.groupBy(periods, (row) => row.agreementId);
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
        periods: (periodsOf.get(row.id) ?? []).map((item) => ({
          campaignId: item.campaignId,
          from: item.fromOn,
          to: item.throughOn,
          days: item.days,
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
      if (agreement.periods.length > 0) {
        await executor.insert(agreementInterestPeriods).values(
          agreement.periods.map((period, position) => ({
            agreementId: created!.id,
            position,
            campaignId: period.campaignId,
            fromOn: period.from,
            throughOn: period.to,
            days: period.days,
            baseUsd: period.base.toDecimalString(),
            computedUsd: period.computed.toDecimalString(),
            chargedUsd: period.charged.toDecimalString(),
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

    async interest(caseIds) {
      if (caseIds.length === 0) return [];
      const rows = await executor
        .select({ row: legalInterest, chargeStatus: charges.status })
        .from(legalInterest)
        .leftJoin(charges, eq(charges.id, legalInterest.chargeId))
        .where(inArray(legalInterest.caseId, [...caseIds]))
        .orderBy(asc(legalInterest.createdAt), asc(legalInterest.throughOn));
      return rows.map(({ row, chargeStatus }) => ({
        id: row.id,
        caseId: row.caseId,
        campaignId: row.campaignId,
        chargeId: row.chargeId,
        isVoided: row.voidReason !== null || chargeStatus === "voided",
        from: row.fromOn,
        through: row.throughOn,
        days: row.days,
        computed: Money.parse(row.computedUsd),
        charged: Money.parse(row.chargedUsd),
        createdAt: row.createdAt,
      }));
    },

    async insertInterest(row, actorId) {
      const [created] = await executor
        .insert(legalInterest)
        .values({
          caseId: row.caseId,
          campaignId: row.campaignId,
          chargeId: row.chargeId,
          fromOn: row.from,
          throughOn: row.through,
          days: row.days,
          computedUsd: row.computed.toDecimalString(),
          chargedUsd: row.charged.toDecimalString(),
          createdBy: actorId,
        })
        .returning({ id: legalInterest.id });
      return created!;
    },

    async voidInterest(id, reason, actorId) {
      await executor
        .update(legalInterest)
        .set({ voidReason: reason, voidedBy: actorId })
        .where(and(eq(legalInterest.id, id), isNull(legalInterest.voidReason)));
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

    async lastDecidedMonths(customerId) {
      const rows = await executor
        .select({ campaignId: lateInterestDecisions.campaignId, month: max(lateInterestDecisions.month) })
        .from(lateInterestDecisions)
        .where(eq(lateInterestDecisions.customerId, customerId))
        .groupBy(lateInterestDecisions.campaignId);
      return new Map(rows.flatMap((row) => (row.month ? [[row.campaignId, row.month] as const] : [])));
    },

    async receipts(customerId) {
      const rows = await executor
        .select({ entryId: ledgerEntries.id, paymentId: payments.id, receiptNumber: payments.receiptNumber })
        .from(ledgerEntries)
        .innerJoin(payments, eq(payments.id, ledgerEntries.sourceId))
        .where(and(eq(ledgerEntries.customerId, customerId), eq(ledgerEntries.sourceType, "payment")));
      return new Map(rows.map(({ entryId, ...receipt }) => [entryId, receipt]));
    },

    async rateInForce(customerId, isoDate) {
      const [customer] = await executor
        .select({ fixed: customers.fixedExchangeRate })
        .from(customers)
        .where(eq(customers.id, customerId));
      return customer?.fixed ?? (await drizzleDailyRateRepository(executor).currentOn(isoDate))?.rate ?? null;
    },
  };
}
