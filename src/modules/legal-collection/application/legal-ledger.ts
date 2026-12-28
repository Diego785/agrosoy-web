import type {
  ChargeRepository,
  OpeningBalanceRepository,
} from "@/modules/collections/application/collection-ports";
import {
  addDays,
  agreementOn,
  lastDayOf,
  splitDebt,
  standingEntries,
  type AgreementWindow,
  type InterestEntry,
} from "@/modules/collections/domain/interest";
import type { FileStore } from "@/modules/files/application/file-ports";
import type { LedgerRepository } from "@/modules/receivables/application/ledger-ports";
import type { AuditTrail } from "@/shared/application/audit-trail";
import type { SettingsStore } from "@/shared/application/settings-store";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import {
  defaultInterestStart,
  interestRun,
  latestDay,
  totalInterest,
  type InterestPeriod,
} from "../domain/daily-interest";
import { caseStatus, installmentProgress, isOpenStatus } from "../domain/legal-case";
import type {
  AgreementRecord,
  AgreementView,
  CampaignLabel,
  CaseCampaignRecord,
  CaseCampaignView,
  CollectedView,
  InstallmentView,
  InterestRecord,
  LegalCampaign,
  LegalCaseRecord,
  LegalCaseRepository,
  LegalCaseSummary,
  LegalCustomer,
  LegalLookups,
} from "./legal-ports";

// The figures of legal collection (D74), worked out from the ledger on each visit. Interest runs by
// the day without touching the ledger; it becomes a charge when something fixes it.

export type LegalDeps = {
  cases: LegalCaseRepository;
  lookups: LegalLookups;
  charges: Pick<ChargeRepository, "insert" | "markVoided">;
  openingBalances: Pick<OpeningBalanceRepository, "insert" | "hasRecorded">;
  ledger: LedgerRepository;
  files: Pick<FileStore, "remove">;
  settings: SettingsStore;
  audit: AuditTrail;
  /** Today's business date in Bolivia. */
  today: () => string;
};

export type ReadDeps = Pick<LegalDeps, "cases" | "lookups" | "today">;

export const fail = (field: string, message: string): never => {
  throw new DomainError("VALIDATION_FAILED", { fieldErrors: { [field]: [message] } });
};

/** "2026-12-10" as "10/12/2026", for messages and the reasons stored with charges. */
export const dmy = (isoDate: string) => isoDate.split("-").toReversed().join("/");

export const positive = (amount: Money) => (amount.isPositive() ? amount : Money.zero());

export const label = (campaign: LegalCampaign): CampaignLabel => ({
  id: campaign.id,
  season: campaign.season,
  year: campaign.year,
});

/** One customer's ledger as legal collection reads it: standing entries, agreements, due dates. */
export type CustomerLedger = {
  customerId: string;
  standing: InterestEntry[];
  windows: AgreementWindow[];
  extensionOf: Map<string, string>;
  /** The last month late interest already charged or waived, per campaign (D38). */
  lastDecided: Map<string, string>;
};

// One query at a time: the commands run inside a transaction, on a single connection.
export async function customerLedger(
  deps: Pick<LegalDeps, "cases" | "lookups">,
  customerId: string,
): Promise<CustomerLedger> {
  const standing = standingEntries(await deps.lookups.entries(customerId));
  const windows = await deps.cases.windows([customerId]);
  const extensions = await deps.lookups.extensions(customerId);
  const lastDecided = await deps.lookups.lastDecidedMonths(customerId);
  return {
    customerId,
    standing,
    windows,
    extensionOf: new Map(extensions.map((extension) => [extension.campaignId, extension.dueOn])),
    lastDecided,
  };
}

export function campaignEntries(ledger: CustomerLedger, campaignId: string) {
  return ledger.standing.filter((entry) => entry.campaignId === campaignId);
}

/** Capital and interest owed in a campaign, payments under an agreement covering capital first. */
export function campaignSplit(ledger: CustomerLedger, campaignId: string) {
  return splitDebt(
    campaignEntries(ledger, campaignId),
    undefined,
    agreementOn(ledger.windows, ledger.customerId, campaignId),
  );
}

export function dueOnOf(ledger: CustomerLedger, campaign: LegalCampaign): string {
  const extension = ledger.extensionOf.get(campaign.id);
  return extension && extension > campaign.dueOn ? extension : campaign.dueOn;
}

/** Where a campaign's interest starts: the day after it falls due, or after the last month charged (D38). */
export function interestStartOf(ledger: CustomerLedger, campaign: LegalCampaign): string {
  const decided = ledger.lastDecided.get(campaign.id);
  return latestDay(
    defaultInterestStart(dueOnOf(ledger, campaign)),
    decided && addDays(lastDayOf(decided), 1),
  );
}

/** A case with everything its figures come from. */
export type CaseFile = {
  record: LegalCaseRecord;
  customer: LegalCustomer;
  ledger: CustomerLedger;
  /** The case's campaigns, oldest first. */
  campaigns: (LegalCampaign & CaseCampaignRecord)[];
  /** Every campaign, for what an agreement covered before one left the case. */
  campaignById: Map<string, LegalCampaign>;
  /** Oldest first. */
  agreements: AgreementRecord[];
  interest: InterestRecord[];
};

export async function caseFiles(
  deps: Pick<LegalDeps, "cases" | "lookups">,
  records: readonly LegalCaseRecord[],
): Promise<CaseFile[]> {
  if (records.length === 0) return [];
  const ids = records.map((record) => record.id);
  const customers = await deps.lookups.customers([...new Set(records.map((record) => record.customerId))]);
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const campaignById = new Map((await deps.lookups.campaigns()).map((campaign) => [campaign.id, campaign]));
  const agreementsOf = Map.groupBy(await deps.cases.agreements(ids), (agreement) => agreement.caseId);
  const interestOf = Map.groupBy(await deps.cases.interest(ids), (row) => row.caseId);
  const ledgers = new Map<string, CustomerLedger>();
  const files: CaseFile[] = [];
  for (const record of records) {
    const customer = customerById.get(record.customerId);
    if (!customer) continue;
    let ledger = ledgers.get(record.customerId);
    if (!ledger) {
      ledger = await customerLedger(deps, record.customerId);
      ledgers.set(record.customerId, ledger);
    }
    files.push({
      record,
      customer,
      ledger,
      campaigns: record.campaigns
        .flatMap((own) => {
          const campaign = campaignById.get(own.campaignId);
          return campaign ? [{ ...campaign, ...own }] : [];
        })
        .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn)),
      campaignById,
      agreements: agreementsOf.get(record.id) ?? [],
      interest: interestOf.get(record.id) ?? [],
    });
  }
  return files;
}

/**
 * The day a campaign's interest is already charged through: its start, the last days that became a
 * figure, or the last capital installment of an agreement, unless it was cancelled earlier.
 */
export function chargedThrough(file: CaseFile, campaign: CaseCampaignRecord): string {
  return latestDay(
    campaign.interestFrom,
    ...file.interest
      .filter((row) => row.campaignId === campaign.campaignId && !row.isVoided)
      .map((row) => row.through),
    ...file.agreements
      .filter((agreement) => agreement.periods.some((period) => period.campaignId === campaign.campaignId))
      .map((agreement) =>
        agreement.cancelledOn && agreement.cancelledOn < agreement.interestThrough
          ? agreement.cancelledOn
          : agreement.interestThrough,
      ),
  );
}

/** The interest that has run in a campaign since it was last charged, up to a day or to its closing. */
export function runningInterest(
  file: CaseFile,
  campaign: CaseCampaignRecord,
  day: string,
  entries: readonly InterestEntry[] = campaignEntries(file.ledger, campaign.campaignId),
): InterestPeriod[] {
  const until = campaign.interestUntil;
  return interestRun({
    entries,
    openedOn: file.record.openedOn,
    from: chargedThrough(file, campaign),
    to: until && until < day ? until : day,
    ratePercent: file.record.ratePercent,
    capitalFirstOn: agreementOn(file.ledger.windows, file.record.customerId, campaign.campaignId),
  });
}

export const periodView = (period: InterestPeriod) => ({
  from: period.from,
  to: period.to,
  days: period.days,
  baseUsd: period.base.toDecimalString(),
  usdAmount: period.amount.toDecimalString(),
});

function campaignView(
  file: CaseFile,
  campaign: CaseFile["campaigns"][number],
  day: string,
): CaseCampaignView {
  const { capital, interest } = campaignSplit(file.ledger, campaign.id);
  const running = file.record.closedOn ? [] : runningInterest(file, campaign, day);
  const run = totalInterest(running);
  return {
    ...label(campaign),
    dueOn: dueOnOf(file.ledger, campaign),
    capitalUsd: capital.toDecimalString(),
    interestUsd: interest.add(run).toDecimalString(),
    chargedInterestUsd: interest.toDecimalString(),
    runningInterestUsd: run.toDecimalString(),
    totalUsd: capital.add(interest).add(run).toDecimalString(),
    interestFrom: campaign.interestFrom,
    interestUntil: campaign.interestUntil,
    chargedThrough: chargedThrough(file, campaign),
    running: running.map(periodView),
  };
}

/** The payments of a campaign from a day until another, split as they were applied. */
export function paymentsIn(
  ledger: CustomerLedger,
  campaignId: string,
  days: { from?: string; until?: string | null; to?: string },
) {
  const { payments } = campaignSplit(ledger, campaignId);
  return campaignEntries(ledger, campaignId).flatMap((entry) => {
    const split = payments.get(entry.id);
    if (!split) return [];
    if (days.from && entry.date < days.from) return [];
    if (days.until && entry.date >= days.until) return [];
    if (days.to && entry.date > days.to) return [];
    return [{ entryId: entry.id, date: entry.date, campaignId, ...split }];
  });
}

export function collectedView(payments: readonly { toCapital: Money; toInterest: Money }[]): CollectedView {
  const capital = Money.sum(payments.map((payment) => payment.toCapital));
  const interest = Money.sum(payments.map((payment) => payment.toInterest));
  return {
    capitalUsd: capital.toDecimalString(),
    interestUsd: interest.toDecimalString(),
    totalUsd: capital.add(interest).toDecimalString(),
  };
}

export function agreementView(file: CaseFile, agreement: AgreementRecord, today: string): AgreementView {
  // What the customer paid toward the agreement: payments from its day until a cancellation.
  const payments = file.campaigns.flatMap((campaign) =>
    paymentsIn(file.ledger, campaign.id, { from: agreement.agreedOn, until: agreement.cancelledOn }),
  );
  const paid = {
    capital: Money.sum(payments.map((payment) => payment.toCapital)),
    interest: Money.sum(payments.map((payment) => payment.toInterest)),
  };
  return {
    id: agreement.id,
    agreedOn: agreement.agreedOn,
    capitalUsd: agreement.capital.toDecimalString(),
    interestUsd: agreement.interest.toDecimalString(),
    interestOwedUsd: agreement.interestOwed.toDecimalString(),
    projectedUsd: agreement.projected.toDecimalString(),
    interestThrough: agreement.interestThrough,
    interestReason: agreement.interestReason,
    periods: agreement.periods.flatMap((period) => {
      const campaign = file.campaignById.get(period.campaignId);
      if (!campaign) return [];
      return [
        {
          campaign: label(campaign),
          from: period.from,
          to: period.to,
          days: period.days,
          baseUsd: period.base.toDecimalString(),
          computedUsd: period.computed.toDecimalString(),
          chargedUsd: period.charged.toDecimalString(),
        },
      ];
    }),
    notes: agreement.notes,
    status: agreement.status,
    cancelledOn: agreement.cancelledOn,
    cancelReason: agreement.cancelReason,
    givenBackUsd: agreement.givenBack?.toDecimalString() ?? null,
    installments: installmentProgress(agreement.installments, paid, today).map((item): InstallmentView => ({
      dueOn: item.dueOn,
      kind: item.kind,
      usdAmount: item.amount.toDecimalString(),
      paidUsd: item.paid.toDecimalString(),
      status: item.status,
    })),
    paidCapitalUsd: paid.capital.toDecimalString(),
    paidInterestUsd: paid.interest.toDecimalString(),
  };
}

/** What came in since the case opened, in its campaigns. */
export const collectedPayments = (file: CaseFile, days: { from?: string; to?: string } = {}) =>
  file.campaigns.flatMap((campaign) =>
    paymentsIn(file.ledger, campaign.id, {
      from: latestDay(file.record.openedOn, days.from),
      to: days.to,
    }),
  );

export function summarize(file: CaseFile, today: string): LegalCaseSummary {
  const { record, customer } = file;
  const campaigns = file.campaigns.map((campaign) => campaignView(file, campaign, today));
  const sum = (pick: (campaign: CaseCampaignView) => string) =>
    Money.sum(campaigns.map((campaign) => Money.parse(pick(campaign))));
  const total = sum((campaign) => campaign.totalUsd);
  const latest = file.agreements.at(-1);
  const agreement = latest ? agreementView(file, latest, today) : null;
  // Paid late, an agreement can leave interest behind: the case stays open until that is settled too.
  const fullyPaid =
    !!agreement && agreement.installments.every((item) => item.status === "paid") && !total.isPositive();
  const standing = agreement?.status === "active" ? agreement.installments : [];
  return {
    id: record.id,
    status: caseStatus({
      closedOn: record.closedOn,
      agreement: latest ? { status: latest.status, fullyPaid } : null,
    }),
    openedOn: record.openedOn,
    closedOn: record.closedOn,
    ratePercent: record.ratePercent,
    exchangeRate: record.exchangeRate.toDecimalString(),
    stage: record.stage,
    fileNumber: record.fileNumber,
    filedOn: record.filedOn,
    lawyer: record.lawyer,
    notes: record.notes,
    customer: {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      technicianId: customer.technicianId,
      technicianName: customer.technicianName,
    },
    campaigns,
    capitalUsd: sum((campaign) => campaign.capitalUsd).toDecimalString(),
    interestUsd: sum((campaign) => campaign.interestUsd).toDecimalString(),
    runningInterestUsd: sum((campaign) => campaign.runningInterestUsd).toDecimalString(),
    totalUsd: total.toDecimalString(),
    totalBob: record.exchangeRate.toBob(positive(total)).toDecimalString(),
    collected: collectedView(collectedPayments(file)),
    agreement,
    overdueInstallments: standing.filter((item) => item.status === "overdue").length,
    nextInstallment: standing.find((item) => item.status !== "paid") ?? null,
  };
}

/** The customer's open case, or null. */
export async function openCaseOf(deps: ReadDeps, customerId: string): Promise<CaseFile | null> {
  const files = await caseFiles(deps, await deps.cases.list(customerId));
  return files.find((file) => isOpenStatus(summarize(file, deps.today()).status)) ?? null;
}
