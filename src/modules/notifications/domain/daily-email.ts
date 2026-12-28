import type { ContentUnit, SaleUnit } from "@/modules/catalog/domain/product";

/**
 * One email a day per person, only when something waits for them (D66): a keeper's warehouses, and
 * what administration watches across all of them.
 */
export const EMAIL_KINDS = ["daily", "test"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** "sending" is written before the email goes, so it is never sent twice; it ends sent or failed. */
export const EMAIL_STATUSES = ["sending", "sent", "failed"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

/** The daily emails go from 7:00, Bolivia time. */
export const DAILY_EMAIL_HOUR = 7;

/** Bolivia keeps UTC−4 all year, with no daylight saving. */
const BOLIVIA_OFFSET_HOURS = -4;

/** Whether the day's emails may go: from 7:00 in Bolivia until midnight. */
export function isDailyEmailDue(now: Date): boolean {
  const hour = (now.getUTCHours() + 24 + BOLIVIA_OFFSET_HOURS) % 24;
  return hour >= DAILY_EMAIL_HOUR;
}

type Named = { id: string; name: string };

/** A presentation as an email names it, in its sale unit (D52). */
export type DigestPresentation = {
  code: string;
  productName: string;
  content: string;
  unit: ContentUnit;
  saleUnit: SaleUnit;
};

export type DigestLot = {
  warehouse: Named;
  presentation: DigestPresentation;
  lotCode: string;
  expiresOn: string;
  /** Days left; negative once it expired. */
  days: number;
  quantity: string;
};

export type DigestMinimum = {
  warehouse: Named;
  presentation: DigestPresentation;
  minimum: string;
  held: string;
};

export type DigestTransfer = {
  id: string;
  shippedOn: string;
  from: Named;
  to: Named;
  lineCount: number;
  /** Days since it was shipped. */
  days: number;
};

export type DigestCustomer = { id: string; name: string; overdue: string };

/** An installment of a legal payment agreement (D74): what is still owed of it. */
export type DigestInstallment = {
  caseId: string;
  customer: Named;
  dueOn: string;
  kind: "capital" | "interest";
  pendingUsd: string;
  overdue: boolean;
};

/** What waits for one person today. */
export type Digest = {
  /** Lots with stock in the warehouses they keep, expired or expiring within 30 days. */
  expiringLots: DigestLot[];
  /** Presentations below their minimum in the warehouses they keep (D58). */
  belowMinimum: DigestMinimum[];
  /** Transfers on their way to the warehouses they keep. */
  transfersToReceive: DigestTransfer[];
  /** For administration: transfers in transit more than 3 days, anywhere else. */
  lateTransfers: DigestTransfer[];
  /** For whoever collects: customers past their campaign's due date or extension (D37). */
  overdueCustomers: DigestCustomer[];
  /** For whoever manages legal collection: installments overdue or due within 7 days (D74). */
  legalInstallments: DigestInstallment[];
};

export function isEmptyDigest(digest: Digest): boolean {
  return Object.values(digest).every((items) => items.length === 0);
}
