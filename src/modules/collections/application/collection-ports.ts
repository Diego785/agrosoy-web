import type { Season } from "@/modules/campaigns/domain/campaign";
import type { ExchangeRate } from "@/shared/domain/exchange-rate";
import type { Money } from "@/shared/domain/money";
import type { Allocation, CampaignBalance } from "../domain/allocation";
import type { AgreementWindow, InterestEntry } from "../domain/interest";
import type {
  ChargeConcept,
  ChargeDirection,
  ChargeRecord,
  PaymentMethod,
  PaymentRecord,
} from "../domain/payment";

export type DocumentStatus = "recorded" | "voided";

type CampaignRef = { id: string; season: Season; year: number };
type CustomerRef = { id: string; code: number; name: string };
/** byName is null when the user no longer exists. */
type VoidInfo = { at: Date; byName: string | null; reason: string } | null;

export type PaymentView = {
  id: string;
  receiptNumber: number;
  status: DocumentStatus;
  paymentDate: string;
  customer: CustomerRef & { taxId: string | null; identityCard: string | null };
  currency: "USD" | "BOB";
  amount: string;
  exchangeRate: string;
  usdAmount: string;
  method: PaymentMethod;
  inKindDescription: string | null;
  reference: string | null;
  observations: string | null;
  concept: string | null;
  /** The customer's debt in US$ around this payment; null on payments from before they were kept (D27). */
  balance: { before: string; after: string } | null;
  settlesNote: { id: string; number: number | null } | null;
  allocations: {
    campaign: CampaignRef;
    note: { id: string; number: number | null } | null;
    usdAmount: string;
  }[];
  recorded: { at: Date; byName: string | null; documentId: string | null };
  voided: VoidInfo;
};

export type PaymentListItem = Pick<
  PaymentView,
  "id" | "receiptNumber" | "status" | "paymentDate" | "currency" | "amount" | "usdAmount" | "method"
> & { customerName: string };

export type ChargeView = {
  id: string;
  status: DocumentStatus;
  chargeDate: string;
  customer: CustomerRef;
  campaign: CampaignRef;
  usdAmount: string;
  concept: ChargeConcept;
  direction: ChargeDirection;
  reason: string;
  voided: VoidInfo;
};

/** Debt carried in at go-live (D29); `usdAmount` is negative when it is in the customer's favor. */
export type OpeningBalanceView = {
  id: string;
  status: DocumentStatus;
  balanceDate: string;
  customer: CustomerRef;
  campaign: CampaignRef;
  usdAmount: string;
  note: string | null;
  voided: VoidInfo;
};

export type OpeningBalanceRecord = {
  balanceDate: string;
  customerId: string;
  campaignId: string;
  /** Positive owes, negative is in favor. */
  amount: Money;
  note: string | null;
};

export interface OpeningBalanceRepository {
  insert(balance: OpeningBalanceRecord, createdBy: string): Promise<{ id: string }>;
  findById(id: string): Promise<OpeningBalanceView | undefined>;
  list(query: DocumentQuery): Promise<{ items: OpeningBalanceView[]; total: number }>;
  /** Whether the customer already has one in force in the campaign. */
  hasRecorded(customerId: string, campaignId: string): Promise<boolean>;
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
}

/** An interest proposal administration decided (D38): charged, with its charge, or waived. */
export type InterestDecision = {
  customerId: string;
  campaignId: string;
  /** The month whose interest it is, "2027-01"; with the first two, what is never proposed again. */
  month: string;
  interestDate: string;
  base: Money;
  ratePercent: string;
  outcome: "charged" | "waived";
  chargeId: string | null;
};

/** What late-payment interest reads to work out its proposals, and where decisions are kept. */
export interface LateInterestRepository {
  /** Every customer's ledger in the order it happened, interest and discounts on it flagged. */
  entries(): Promise<InterestEntry[]>;
  campaigns(): Promise<(CampaignRef & { dueOn: string })[]>;
  extensions(): Promise<{ customerId: string; campaignId: string; dueOn: string }[]>;
  /** The interest already charged or waived, by `proposalKey`. */
  decidedKeys(): Promise<Set<string>>;
  /** What legal collection has, as "customerId|campaignId": its interest runs in the case (D74). */
  legalCampaigns(): Promise<Set<string>>;
  customers(ids: readonly string[]): Promise<CustomerRef[]>;
  /** DUPLICATE when one of them was decided meanwhile. */
  record(decisions: readonly InterestDecision[], actorId: string): Promise<void>;
}

/** A charge the system proposes, as administration reviews it. */
export type InterestProposalView = {
  key: string;
  customer: CustomerRef;
  campaign: CampaignRef;
  /** The month whose interest it is, "2027-01". */
  month: string;
  interestDate: string;
  baseUsd: string;
  usdAmount: string;
};

/** `text` is already normalized for comparison; it matches the customer's name or the document's number. */
export type DocumentQuery = {
  text?: string;
  status?: DocumentStatus;
  limit: number;
  offset: number;
};

export interface PaymentRepository {
  insert(
    payment: PaymentRecord,
    allocations: readonly Allocation[],
    receiptNumber: number,
    createdBy: string,
    balance: { before: Money; after: Money },
  ): Promise<{ id: string }>;
  findById(id: string): Promise<PaymentView | undefined>;
  list(query: DocumentQuery & { customerId?: string }): Promise<{ items: PaymentListItem[]; total: number }>;
  receiptNumberInUse(number: number): Promise<boolean>;
  /** Recorded → voided. INVALID_STATE if it was already voided. */
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
  /** Recorded payments received together with this cash note. */
  settling(noteId: string): Promise<string[]>;
}

export interface ChargeRepository {
  insert(charge: ChargeRecord, createdBy: string): Promise<{ id: string }>;
  findById(id: string): Promise<ChargeView | undefined>;
  /** Only the given concepts: charges and discounts are listed on pages of their own. */
  list(
    query: DocumentQuery & { concepts: readonly ChargeConcept[] },
  ): Promise<{ items: ChargeView[]; total: number }>;
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
}

/** The rate in force and the day it was recorded. */
export type CurrentRate = { rate: string; since: string };

export interface DailyRateRepository {
  /** The last rate recorded on or before the date: it stays in force until another replaces it (D36). */
  currentOn(isoDate: string): Promise<CurrentRate | undefined>;
  save(isoDate: string, rate: ExchangeRate, actorId: string): Promise<void>;
}

export type OfficialRate = { rate: string; date: string };

/**
 * Whether the rate in force follows the official one each day (D42), and the last check: the day it
 * was made and the official rate's date then, so the service is asked once a day at most.
 */
export type OfficialRateSettings = {
  followOfficial: boolean;
  checkedOn: string | null;
  officialDate: string | null;
};

/** The central bank's rate, from an outside service. Null when it can't be reached. */
export interface OfficialRateSource {
  latest(): Promise<OfficialRate | null>;
}

/** What a customer owes in legal collection, up to today (D74). */
export type LegalDebt = {
  caseId: string;
  openedOn: string;
  /** Bolivianos per dollar agreed for this debt. */
  exchangeRate: string;
  campaignIds: string[];
  capitalUsd: string;
  interestUsd: string;
  totalUsd: string;
  totalBob: string;
  /** With an agreement in force, payments cover capital first. */
  hasAgreement: boolean;
};

/** Legal collection, as payments see it. */
export interface LegalPayments {
  /** The customer's open case, or null. */
  debtOf(customerId: string): Promise<LegalDebt | null>;
  /** Charges the interest that ran up to a payment's day in these campaigns, before it is applied. */
  chargeInterest(
    customerId: string,
    day: string,
    campaignIds: readonly string[],
    actorId: string,
  ): Promise<void>;
}

/** Facts from other modules a payment or charge needs. */
export interface CollectionLookups {
  customer(id: string): Promise<{ isActive: boolean; fixedExchangeRate: string | null } | undefined>;
  campaignOn(isoDate: string): Promise<{ id: string; status: "open" | "closed" } | undefined>;
  campaignStatus(id: string): Promise<"open" | "closed" | undefined>;
  /** A confirmed delivery note, to apply a payment to it. */
  confirmedNote(id: string): Promise<{ customerId: string; campaignId: string } | undefined>;
  /** What the customer owes per campaign, from the ledger. */
  balances(customerId: string): Promise<CampaignBalance[]>;
  /** The customer's ledger in the order it happened, in one campaign if given, interest flagged (D45, D49). */
  debtEntries(customerId: string, campaignId?: string): Promise<InterestEntry[]>;
  /** The customer's payment agreements of legal cases (D74). */
  agreementWindows(customerId: string): Promise<AgreementWindow[]>;
  /** Whether the campaign is in an open legal case of the customer: it takes legal fees once closed (D74). */
  inOpenLegalCase(customerId: string, campaignId: string): Promise<boolean>;
}
