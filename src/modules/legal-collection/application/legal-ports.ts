import type { AgreementWindow, InterestEntry } from "@/modules/collections/domain/interest";
import type { Money } from "@/shared/domain/money";
import type { CaseStatus, Installment, InstallmentStatus, AgreementTerms } from "../domain/legal-case";

export type CaseDetails = {
  fileNumber: string | null;
  filedOn: string | null;
  lawyer: string | null;
  notes: string | null;
};

export type LegalCaseRecord = CaseDetails & {
  id: string;
  customerId: string;
  openedOn: string;
  closedOn: string | null;
  closeReason: string | null;
  campaignIds: string[];
  createdAt: Date;
};

export type AgreementRecord = {
  id: string;
  caseId: string;
  agreedOn: string;
  capital: Money;
  interest: Money;
  interestOwed: Money;
  /** The interest the rate gave up to the month of the last capital installment. */
  projected: Money;
  interestThrough: string;
  interestReason: string | null;
  months: AgreementMonthRecord[];
  installments: Installment[];
  notes: string | null;
  status: "active" | "cancelled";
  cancelledOn: string | null;
  cancelReason: string | null;
  givenBack: Money | null;
  createdAt: Date;
};

export type AgreementMonthRecord = { month: string; base: Money; computed: Money; charged: Money };

export type PastInterestRecord = {
  caseId: string;
  campaignId: string;
  chargeId: string;
  chargeVoided: boolean;
  fromMonth: string;
  toMonth: string;
  months: number;
  computed: Money;
  charged: Money;
  createdAt: Date;
};

/** Legal cases, their agreements and the past interest they charged (D69). */
export interface LegalCaseRepository {
  insert(
    record: CaseDetails & { customerId: string; openedOn: string; campaignIds: readonly string[] },
    actorId: string,
  ): Promise<{ id: string }>;
  update(id: string, details: CaseDetails): Promise<void>;
  setCampaigns(id: string, campaignIds: readonly string[]): Promise<void>;
  close(id: string, closedOn: string, reason: string): Promise<void>;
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
      months: readonly AgreementMonthRecord[];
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
  pastInterest(caseIds: readonly string[]): Promise<PastInterestRecord[]>;
  insertPastInterest(
    rows: readonly Omit<PastInterestRecord, "chargeVoided" | "createdAt">[],
    actorId: string,
  ): Promise<void>;
  /** The agreements' windows, of these customers or of everyone (D69). */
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
  /** The months of interest already charged or waived, as "campaignId|2026-01". */
  decidedMonths(customerId: string): Promise<Set<string>>;
}

export type CampaignLabel = { id: string; season: "summer" | "winter"; year: number };

/** A case's campaign as the pages show it. */
export type CaseCampaignView = CampaignLabel & {
  dueOn: string;
  capitalUsd: string;
  interestUsd: string;
  totalUsd: string;
};

export type InstallmentView = {
  dueOn: string;
  kind: Installment["kind"];
  usdAmount: string;
  paidUsd: string;
  status: InstallmentStatus;
};

export type AgreementView = {
  id: string;
  agreedOn: string;
  capitalUsd: string;
  interestUsd: string;
  interestOwedUsd: string;
  /** The interest charged ahead as the rate gives it, and the month it runs through. */
  projectedUsd: string;
  interestThrough: string;
  interestReason: string | null;
  months: { month: string; baseUsd: string; computedUsd: string; chargedUsd: string }[];
  notes: string | null;
  status: "active" | "cancelled";
  cancelledOn: string | null;
  cancelReason: string | null;
  givenBackUsd: string | null;
  installments: InstallmentView[];
  paidCapitalUsd: string;
  paidInterestUsd: string;
};

export type LegalCaseSummary = CaseDetails & {
  id: string;
  status: CaseStatus;
  openedOn: string;
  closedOn: string | null;
  customer: Pick<LegalCustomer, "id" | "code" | "name" | "technicianId" | "technicianName">;
  campaigns: CaseCampaignView[];
  capitalUsd: string;
  interestUsd: string;
  totalUsd: string;
  /** The standing agreement, or the latest cancelled one. */
  agreement: AgreementView | null;
  overdueInstallments: number;
  nextInstallment: InstallmentView | null;
};

export type PastInterestMonthView = { month: string; baseUsd: string; usdAmount: string };

export type PastInterestPreview = CampaignLabel & {
  dueOn: string;
  months: PastInterestMonthView[];
  usdAmount: string;
};

export type LegalCaseDetail = LegalCaseSummary & {
  closeReason: string | null;
  ratePercent: string;
  pastInterest: (CampaignLabel & {
    chargeId: string;
    chargeVoided: boolean;
    fromMonth: string;
    toMonth: string;
    months: number;
    computedUsd: string;
    chargedUsd: string;
  })[];
  pendingPastInterest: PastInterestPreview[];
  earlierAgreements: AgreementView[];
};

/** A campaign the customer owes in, offered when a case is opened. */
export type OwedCampaignView = CampaignLabel & {
  dueOn: string;
  isOverdue: boolean;
  totalUsd: string;
  /** Already in another open case of the customer. */
  inCase: boolean;
};
