import type { AgreementWindow, InterestEntry } from "@/modules/collections/domain/interest";
import type { ExchangeRate } from "@/shared/domain/exchange-rate";
import type { Money } from "@/shared/domain/money";
import type {
  AgreementTerms,
  CaseStage,
  CaseStatus,
  Installment,
  InstallmentStatus,
} from "../domain/legal-case";

export type CaseDetails = {
  stage: CaseStage | null;
  fileNumber: string | null;
  filedOn: string | null;
  lawyer: string | null;
  notes: string | null;
};

/** What the case charges and collects at: percent a month, and bolivianos per dollar. */
export type CaseTerms = { ratePercent: string; exchangeRate: ExchangeRate };

/** A campaign of a case and the days its interest runs. */
export type CaseCampaignRecord = { campaignId: string; interestFrom: string; interestUntil: string | null };

export type LegalCaseRecord = CaseDetails &
  CaseTerms & {
    id: string;
    customerId: string;
    openedOn: string;
    closedOn: string | null;
    closeReason: string | null;
    campaigns: CaseCampaignRecord[];
    createdAt: Date;
  };

export type AgreementRecord = {
  id: string;
  caseId: string;
  agreedOn: string;
  capital: Money;
  interest: Money;
  interestOwed: Money;
  /** The interest the rate gave up to the last capital installment. */
  projected: Money;
  interestThrough: string;
  interestReason: string | null;
  periods: AgreementPeriodRecord[];
  installments: Installment[];
  notes: string | null;
  status: "active" | "cancelled";
  cancelledOn: string | null;
  cancelReason: string | null;
  givenBack: Money | null;
  createdAt: Date;
};

export type AgreementPeriodRecord = {
  campaignId: string;
  from: string;
  to: string;
  days: number;
  base: Money;
  computed: Money;
  charged: Money;
};

/** Interest that became a figure: the days it covers in a campaign and what was charged for them. */
export type InterestRecord = {
  id: string;
  caseId: string;
  campaignId: string;
  /** Null when the days were waived. */
  chargeId: string | null;
  /** Voided here, or through its charge: its days run again. */
  isVoided: boolean;
  from: string;
  through: string;
  days: number;
  computed: Money;
  charged: Money;
  createdAt: Date;
};

/** Legal cases, their agreements and the interest they charged (D74). */
export interface LegalCaseRepository {
  insert(
    record: CaseDetails &
      CaseTerms & { customerId: string; openedOn: string; campaigns: readonly CaseCampaignRecord[] },
    actorId: string,
  ): Promise<{ id: string }>;
  update(id: string, details: CaseDetails & CaseTerms): Promise<void>;
  addCampaigns(id: string, campaigns: readonly CaseCampaignRecord[]): Promise<void>;
  removeCampaign(id: string, campaignId: string): Promise<void>;
  setInterestDays(
    id: string,
    campaignId: string,
    days: Partial<Pick<CaseCampaignRecord, "interestFrom" | "interestUntil">>,
  ): Promise<void>;
  close(id: string, closedOn: string, reason: string): Promise<void>;
  /** Only a case that never charged interest nor had an agreement. */
  remove(id: string): Promise<void>;
  findById(id: string): Promise<LegalCaseRecord | undefined>;
  /** Every case, or one customer's. */
  list(customerId?: string): Promise<LegalCaseRecord[]>;
  /** Oldest first. */
  agreements(caseIds: readonly string[]): Promise<AgreementRecord[]>;
  insertAgreement(
    caseId: string,
    agreement: AgreementTerms & {
      interestOwed: Money;
      projected: Money;
      interestThrough: string;
      interestReason: string | null;
      periods: readonly AgreementPeriodRecord[];
      adjustmentChargeIds: readonly string[];
      notes: string | null;
    },
    actorId: string,
  ): Promise<{ id: string }>;
  cancelAgreement(
    id: string,
    cancellation: {
      cancelledOn: string;
      reason: string;
      givenBack: Money;
      givenBackChargeIds: readonly string[];
    },
    actorId: string,
  ): Promise<void>;
  /** Oldest first. */
  interest(caseIds: readonly string[]): Promise<InterestRecord[]>;
  insertInterest(
    row: Omit<InterestRecord, "id" | "isVoided" | "createdAt">,
    actorId: string,
  ): Promise<{ id: string }>;
  voidInterest(id: string, reason: string, actorId: string): Promise<void>;
  /** The agreements' windows, of these customers or of everyone (D74). */
  windows(customerIds?: readonly string[]): Promise<AgreementWindow[]>;
}

export type LegalCustomer = {
  id: string;
  code: number;
  name: string;
  isActive: boolean;
  technicianId: string | null;
  technicianName: string | null;
};

export type LegalCampaign = {
  id: string;
  season: "summer" | "winter";
  year: number;
  startsOn: string;
  dueOn: string;
  status: "open" | "closed";
};

/** What legal collection reads from customers, campaigns and the ledger. */
export interface LegalLookups {
  customers(ids: readonly string[]): Promise<LegalCustomer[]>;
  /** Every customer, inactive ones too: a debtor is often deactivated before going to legal. */
  customerOptions(): Promise<{ id: string; code: number; name: string; isActive: boolean }[]>;
  campaigns(): Promise<LegalCampaign[]>;
  /** The customer's later due dates, per campaign (D37). */
  extensions(customerId: string): Promise<{ campaignId: string; dueOn: string }[]>;
  /** The customer's ledger in the order it happened, interest flagged; voids still in. */
  entries(customerId: string): Promise<InterestEntry[]>;
  /** The last month of interest already charged or waived before the case, per campaign ("2026-01"). */
  lastDecidedMonths(customerId: string): Promise<Map<string, string>>;
  /** The payment behind each ledger entry of the customer, by entry id. */
  receipts(customerId: string): Promise<Map<string, { paymentId: string; receiptNumber: number }>>;
  /** The customer's fixed rate or, without one, the last recorded by that day (D36). */
  rateInForce(customerId: string, isoDate: string): Promise<string | null>;
}

export type CampaignLabel = { id: string; season: "summer" | "winter"; year: number };

/** A stretch of days on the same capital, as the pages show it. */
export type InterestPeriodView = {
  from: string;
  to: string;
  days: number;
  baseUsd: string;
  usdAmount: string;
};

/** Interest already charged for some days of a campaign. */
export type InterestChargeView = {
  id: string;
  isVoided: boolean;
  from: string;
  through: string;
  days: number;
  computedUsd: string;
  chargedUsd: string;
};

/** A case's campaign as the pages show it, its interest up to today. */
export type CaseCampaignView = CampaignLabel & {
  dueOn: string;
  capitalUsd: string;
  /** Charged and still owed, plus what has run since. */
  interestUsd: string;
  chargedInterestUsd: string;
  runningInterestUsd: string;
  totalUsd: string;
  /** The day interest starts, and the day it was closed at, if it was. */
  interestFrom: string;
  interestUntil: string | null;
  /** The day interest is already charged through: it runs from here. */
  chargedThrough: string;
  running: InterestPeriodView[];
};

export type InstallmentView = {
  dueOn: string;
  kind: Installment["kind"];
  usdAmount: string;
  paidUsd: string;
  status: InstallmentStatus;
};

export type AgreementPeriodView = {
  campaign: CampaignLabel;
  from: string;
  to: string;
  days: number;
  baseUsd: string;
  computedUsd: string;
  chargedUsd: string;
};

export type AgreementView = {
  id: string;
  agreedOn: string;
  capitalUsd: string;
  interestUsd: string;
  interestOwedUsd: string;
  /** The interest charged ahead as the rate gives it, and the day it runs through. */
  projectedUsd: string;
  interestThrough: string;
  interestReason: string | null;
  periods: AgreementPeriodView[];
  notes: string | null;
  status: "active" | "cancelled";
  cancelledOn: string | null;
  cancelReason: string | null;
  givenBackUsd: string | null;
  installments: InstallmentView[];
  paidCapitalUsd: string;
  paidInterestUsd: string;
};

/** What came in since the case opened: capital recovered, interest paid, and both together. */
export type CollectedView = { capitalUsd: string; interestUsd: string; totalUsd: string };

export type LegalCaseSummary = CaseDetails & {
  id: string;
  status: CaseStatus;
  openedOn: string;
  closedOn: string | null;
  ratePercent: string;
  exchangeRate: string;
  customer: Pick<LegalCustomer, "id" | "code" | "name" | "technicianId" | "technicianName">;
  campaigns: CaseCampaignView[];
  capitalUsd: string;
  interestUsd: string;
  runningInterestUsd: string;
  totalUsd: string;
  /** The total at the case's exchange rate. */
  totalBob: string;
  collected: CollectedView;
  /** The standing agreement, or the latest cancelled one. */
  agreement: AgreementView | null;
  overdueInstallments: number;
  nextInstallment: InstallmentView | null;
};

/** A payment to a case, split as it was applied. */
export type CollectedPayment = CollectedView & {
  paymentId: string | null;
  receiptNumber: number | null;
  date: string;
  campaign: CampaignLabel;
};

export type LegalCaseDetail = LegalCaseSummary & {
  closeReason: string | null;
  interestCharges: (InterestChargeView & { campaign: CampaignLabel; canVoid: boolean })[];
  payments: CollectedPayment[];
  earlierAgreements: AgreementView[];
  /** Whether it can still be withdrawn: nothing was charged, agreed or collected in it. */
  canRemove: boolean;
};

/** A campaign the customer owes in, offered when a case is opened. */
export type OwedCampaignView = CampaignLabel & {
  dueOn: string;
  isOverdue: boolean;
  totalUsd: string;
  /** Where its interest would start. */
  interestFrom: string;
  /** Already in another open case of the customer. */
  inCase: boolean;
};
