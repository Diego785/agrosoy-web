import {
  addDays,
  bolivianAmount,
  firstMonthFrom,
  interestAmount,
  lastDayOf,
  monthName,
  nextMonth,
  splitDebt,
  type InterestEntry,
  type InterestSettings,
} from "@/modules/collections/domain/interest";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";

/**
 * Where a legal case stands (D74): in progress until a payment agreement is signed; with an
 * agreement while it stands; settled once the agreement is paid or administration closes the case
 * with nothing owed; defaulted when the agreement was cancelled because the customer didn't keep it.
 */
export const CASE_STATUSES = ["in_progress", "agreement", "settled", "defaulted"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export function caseStatus(input: {
  closedOn: string | null;
  /** The case's latest agreement, if any. */
  agreement: { status: "active" | "cancelled"; fullyPaid: boolean } | null;
}): CaseStatus {
  if (input.closedOn) return "settled";
  if (!input.agreement) return "in_progress";
  if (input.agreement.status === "cancelled") return "defaulted";
  return input.agreement.fullyPaid ? "settled" : "agreement";
}

/** A case still open takes no new case for the same customer, and its campaigns can change. */
export const isOpenStatus = (status: CaseStatus) => status !== "settled";

export const INSTALLMENT_KINDS = ["capital", "interest"] as const;
export type InstallmentKind = (typeof INSTALLMENT_KINDS)[number];

export type Installment = { dueOn: string; kind: InstallmentKind; amount: Money };

export type AgreementTerms = {
  agreedOn: string;
  capital: Money;
  interest: Money;
  installments: Installment[];
};

const fail = (field: string, message: string): never => {
  throw new DomainError("VALIDATION_FAILED", { fieldErrors: { [field]: [message] } });
};

/**
 * A payment agreement as signed: the capital owed, the interest agreed, and the installments that
 * pay them, each on or after the day it was agreed. Capital installments add up to the capital and
 * interest installments to the interest, to the cent.
 */
export function agreementTerms(input: AgreementTerms): AgreementTerms {
  if (!input.capital.isPositive()) fail("installments", "Las campañas del caso no deben capital.");
  if (input.interest.isNegative()) fail("interestUsd", "El interés acordado no puede ser negativo.");
  if (input.installments.length === 0) fail("installments", "Agrega al menos una cuota.");
  for (const installment of input.installments) {
    if (!installment.amount.isPositive()) fail("installments", "Cada cuota debe ser mayor que 0.");
    if (installment.dueOn < input.agreedOn) {
      fail("installments", "Ninguna cuota puede vencer antes del día del acuerdo.");
    }
  }
  const total = (kind: InstallmentKind) =>
    Money.sum(input.installments.filter((item) => item.kind === kind).map((item) => item.amount));
  const capitalTotal = total("capital");
  if (!capitalTotal.equals(input.capital)) {
    fail(
      "installments",
      `Las cuotas de capital suman US$ ${capitalTotal.toDecimalString()} y el capital es US$ ${input.capital.toDecimalString()}.`,
    );
  }
  const interestTotal = total("interest");
  if (!interestTotal.equals(input.interest)) {
    fail(
      "installments",
      `Las cuotas de interés suman US$ ${interestTotal.toDecimalString()} y el interés acordado es US$ ${input.interest.toDecimalString()}.`,
    );
  }
  return {
    ...input,
    installments: input.installments.toSorted(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) ||
        INSTALLMENT_KINDS.indexOf(a.kind) - INSTALLMENT_KINDS.indexOf(b.kind),
    ),
  };
}

export const INSTALLMENT_STATUSES = ["pending", "partial", "paid", "overdue"] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export type InstallmentProgress = Installment & { paid: Money; status: InstallmentStatus };

/**
 * What each installment has received: the capital paid since the agreement fills the capital
 * installments in date order, and the interest paid fills the interest ones. An installment past
 * its day and not fully paid is overdue.
 */
export function installmentProgress(
  installments: readonly Installment[],
  paid: { capital: Money; interest: Money },
  today: string,
): InstallmentProgress[] {
  const left = { ...paid };
  const ordered = installments
    .map((installment, index) => ({ installment, index }))
    .toSorted((a, b) => a.installment.dueOn.localeCompare(b.installment.dueOn) || a.index - b.index);
  const progress = new Map<number, InstallmentProgress>();
  for (const { installment, index } of ordered) {
    const available = left[installment.kind].isPositive() ? left[installment.kind] : Money.zero();
    const covered = available.compare(installment.amount) < 0 ? available : installment.amount;
    left[installment.kind] = left[installment.kind].subtract(covered);
    const status: InstallmentStatus = covered.equals(installment.amount)
      ? "paid"
      : installment.dueOn < today
        ? "overdue"
        : covered.isPositive()
          ? "partial"
          : "pending";
    progress.set(index, { ...installment, paid: covered, status });
  }
  return installments.map((_, index) => progress.get(index)!);
}

export const isFullyPaid = (progress: readonly InstallmentProgress[]) =>
  progress.length > 0 && progress.every((item) => item.status === "paid");

/** One month of interest the customer owed before the case, with the capital it was worked out on. */
export type PastInterestMonth = { month: string; interestDate: string; base: Money; amount: Money };

/**
 * The interest a campaign earned before the case, month by month (D74), as late interest counts it
 * (D38): from the first whole month after its due date plus the grace days, every month that ended
 * before today with capital owed earns the rate on that capital. Months already charged or waived,
 * and those a payment agreement covers, are left out. The months are charged together on one day,
 * so payments before it went to capital and each month's base is the capital owed at its end.
 */
export function pastInterestMonths(input: {
  /** The customer's standing entries in the campaign, in the order they happened. */
  entries: readonly InterestEntry[];
  /** The campaign's due date, or the customer's extension. */
  dueOn: string;
  settings: Pick<InterestSettings, "ratePercent" | "graceDays">;
  /** Months already charged or waived ("2026-01"). */
  decided: ReadonlySet<string>;
  covered: (month: string) => boolean;
  /** The days a payment agreement stood: payments then went to capital first. */
  capitalFirstOn?: (date: string) => boolean;
  today: string;
}): PastInterestMonth[] {
  const months: PastInterestMonth[] = [];
  for (
    let month = firstMonthFrom(addDays(input.dueOn, input.settings.graceDays + 1));
    lastDayOf(month) < input.today;
    month = nextMonth(month)
  ) {
    if (input.decided.has(month) || input.covered(month)) continue;
    const interestDate = lastDayOf(month);
    const base = splitDebt(input.entries, interestDate, input.capitalFirstOn).capital;
    if (!base.isPositive()) continue;
    const amount = interestAmount(base, input.settings.ratePercent);
    if (amount.isPositive()) months.push({ month, interestDate, base, amount });
  }
  return months;
}

/** "de enero a noviembre de 2026 (11 meses)", "de diciembre de 2026 a mayo de 2027 (6 meses)", "de enero de 2026". */
export function monthRange(months: readonly { month: string }[]): string {
  const first = months[0];
  const last = months.at(-1);
  if (!first || !last) return "";
  if (first === last) return `de ${monthName(first.month)}`;
  const from =
    first.month.slice(0, 4) === last.month.slice(0, 4)
      ? monthName(first.month).split(" de ")[0]
      : monthName(first.month);
  return `de ${from} a ${monthName(last.month)} (${months.length} meses)`;
}

/** "3 % por mora de enero a noviembre de 2026 (11 meses)", the reason the past-interest charge carries. */
export function pastInterestReason(months: readonly PastInterestMonth[], ratePercent: string): string {
  const rate = ratePercent.replace(".", ",");
  const first = months[0];
  if (!first) return `${rate} % por mora`;
  if (months.length === 1)
    return `${rate} % por mora ${monthRange(months)} sobre US$ ${bolivianAmount(first.base)}`;
  return `${rate} % por mora ${monthRange(months)}`;
}

/**
 * How the interest agreed differs from the interest owed in the case's campaigns, oldest first: a
 * lower figure is taken off each campaign's interest in turn, never more than it owes (D49); a
 * higher one is charged in the oldest campaign.
 */
export function interestAdjustments(
  owed: readonly { campaignId: string; interest: Money }[],
  agreed: Money,
): { campaignId: string; amount: Money; direction: "debit" | "credit" }[] {
  const total = Money.sum(owed.map((item) => (item.interest.isPositive() ? item.interest : Money.zero())));
  const difference = agreed.subtract(total);
  if (difference.isZero() || owed.length === 0) return [];
  if (difference.isPositive())
    return [{ campaignId: owed[0]!.campaignId, amount: difference, direction: "debit" }];
  let left = difference.negate();
  const credits: { campaignId: string; amount: Money; direction: "credit" }[] = [];
  for (const item of owed) {
    if (!left.isPositive()) break;
    if (!item.interest.isPositive()) continue;
    const amount = left.compare(item.interest) < 0 ? left : item.interest;
    credits.push({ campaignId: item.campaignId, amount, direction: "credit" });
    left = left.subtract(amount);
  }
  return credits;
}

/** The same day `months` months later, or that month's last day when it is shorter: 31/01 + 1 is 28/02. */
export function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split("-").map(Number) as [number, number, number];
  const index = year * 12 + (month - 1) + months;
  const target = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  const last = lastDayOf(target);
  return day > Number(last.slice(8)) ? last : `${target}-${String(day).padStart(2, "0")}`;
}

/**
 * `count` monthly installments of one kind adding up to `total`, the first on `firstDueOn`: equal
 * amounts to the cent, the leftover cents on the last one. What the agreement form fills in.
 */
export function monthlyInstallments(input: {
  total: Money;
  count: number;
  firstDueOn: string;
  kind: InstallmentKind;
}): Installment[] {
  const { total, count, firstDueOn, kind } = input;
  if (count < 1 || !total.isPositive()) return [];
  const each = total.cents / BigInt(count);
  return Array.from({ length: count }, (_, index) => ({
    dueOn: addMonths(firstDueOn, index),
    kind,
    amount: Money.ofCents(index === count - 1 ? total.cents - each * BigInt(count - 1) : each),
  })).filter((installment) => installment.amount.isPositive());
}

/** The month of the agreement's last capital installment ("2027-05"): its interest is charged ahead up to it. */
export function interestThrough(installments: readonly Installment[]): string | null {
  const last = installments
    .filter((installment) => installment.kind === "capital")
    .map((installment) => installment.dueOn)
    .toSorted()
    .at(-1);
  return last ? last.slice(0, 7) : null;
}

/** One month of the interest an agreement charges ahead, on the capital its schedule had pending. */
export type AgreementInterestMonth = { month: string; base: Money; amount: Money };

/**
 * The interest a payment agreement charges ahead (D74): the rate each month from the month it is
 * agreed to the month of its last capital installment, on the capital the schedule still has pending
 * when the month begins, so the month an installment falls in still earns on it. Paying early
 * doesn't lower it. Months already charged, or covered by an earlier agreement, are skipped.
 */
export function agreementInterestMonths(input: {
  agreedOn: string;
  capital: Money;
  installments: readonly Installment[];
  ratePercent: string;
  skip?: (month: string) => boolean;
}): AgreementInterestMonth[] {
  const through = interestThrough(input.installments);
  if (!through) return [];
  const capitalInstallments = input.installments.filter((installment) => installment.kind === "capital");
  const months: AgreementInterestMonth[] = [];
  for (let month = input.agreedOn.slice(0, 7); month <= through; month = nextMonth(month)) {
    if (input.skip?.(month)) continue;
    const due = Money.sum(
      capitalInstallments.filter((item) => item.dueOn < `${month}-01`).map((item) => item.amount),
    );
    const base = input.capital.subtract(due);
    if (!base.isPositive()) continue;
    const amount = interestAmount(base, input.ratePercent);
    if (amount.isPositive()) months.push({ month, base, amount });
  }
  return months;
}

/**
 * `total` split in proportion to `weights`, to the cent, the cents left over going to the first
 * ones: how an interest figure other than the computed one spreads over the agreement's months.
 */
export function proportionalShares(total: Money, weights: readonly Money[]): Money[] {
  const sum = weights.reduce((acc, weight) => acc + weight.cents, 0n);
  if (sum <= 0n) return weights.map(() => Money.zero());
  const shares = weights.map((weight) => (total.cents * weight.cents) / sum);
  let left = total.cents - shares.reduce((acc, share) => acc + share, 0n);
  return shares.map((share, index) => {
    if (left > 0n && weights[index]!.isPositive()) {
      left -= 1n;
      return Money.ofCents(share + 1n);
    }
    return Money.ofCents(share);
  });
}

/**
 * The months charged ahead that a cancellation gives back: those from the first whole month after
 * it, when monthly interest runs again on the capital actually owed (D74).
 */
export function monthsGivenBack<T extends { month: string }>(months: readonly T[], cancelledOn: string): T[] {
  const from = firstMonthFrom(cancelledOn);
  return months.filter((item) => item.month >= from);
}
