import { lastDayOf } from "@/modules/collections/domain/interest";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { divideRoundingHalfUp } from "@/shared/domain/rounding";
import { days360, periodInterest, type InterestPeriod } from "./daily-interest";

/**
 * Where a legal case stands (D74): in progress until a payment agreement is signed; with an
 * agreement while it stands; settled once the agreement is paid with nothing else owed, or administration
 * closes the case; defaulted when the agreement was cancelled because the customer didn't keep it.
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

/** The day of the agreement's last capital installment: its interest is charged ahead up to it. */
export function interestThrough(installments: readonly Installment[]): string | null {
  return (
    installments
      .filter((installment) => installment.kind === "capital")
      .map((installment) => installment.dueOn)
      .toSorted()
      .at(-1) ?? null
  );
}

/** A campaign as the agreement finds it: the capital it owes and the days its interest can still run. */
export type AgreedCampaign = {
  campaignId: string;
  capital: Money;
  /** The day its interest is already charged through. */
  interestFrom: string;
  /** The day administration closed its interest, if it did. */
  interestUntil: string | null;
};

/** Days an agreement charges ahead in one campaign, on the capital its schedule has pending. */
export type AgreementPeriod = InterestPeriod & { campaignId: string };

/**
 * The interest a payment agreement charges ahead (D74): the rate by the day, from the day it is
 * agreed to its last capital installment, on the capital the schedule still has pending. The capital
 * installments fill the campaigns oldest first, as payments will. Paying early doesn't lower it.
 */
export function agreementInterest(input: {
  agreedOn: string;
  /** Oldest first. */
  campaigns: readonly AgreedCampaign[];
  installments: readonly Installment[];
  ratePercent: string;
}): AgreementPeriod[] {
  const through = interestThrough(input.installments);
  if (!through) return [];
  const capitalInstallments = input.installments.filter((installment) => installment.kind === "capital");
  const dueBy = (day: string) =>
    Money.sum(capitalInstallments.filter((item) => item.dueOn <= day).map((item) => item.amount));
  let earlier = Money.zero();
  return input.campaigns.flatMap((campaign) => {
    const before = earlier;
    earlier = earlier.add(campaign.capital);
    const from = campaign.interestFrom > input.agreedOn ? campaign.interestFrom : input.agreedOn;
    const to = campaign.interestUntil && campaign.interestUntil < through ? campaign.interestUntil : through;
    if (from >= to) return [];
    const pendingOn = (day: string) => {
      const covered = dueBy(day).subtract(before);
      if (!covered.isPositive()) return campaign.capital;
      const left = campaign.capital.subtract(covered);
      return left.isPositive() ? left : Money.zero();
    };
    const starts = [
      from,
      ...new Set(capitalInstallments.map((item) => item.dueOn).filter((day) => day > from && day < to)),
    ].toSorted();
    const periods = starts.map((start, index) => ({
      from: start,
      to: starts[index + 1] ?? to,
      base: pendingOn(start),
    }));
    return periodInterest(
      periods.filter((period) => period.base.isPositive()),
      input.ratePercent,
    ).map((period) => ({ ...period, campaignId: campaign.campaignId }));
  });
}

/**
 * `total` split in proportion to `weights`, to the cent, the cents left over going to the first
 * ones: how an interest figure other than the computed one spreads over the agreement's periods.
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
 * What a cancellation gives back of a period charged ahead: the share of its days still to come,
 * when interest runs again on the capital actually owed (D74).
 */
export function givenBackOf(
  period: { from: string; to: string; days: number; charged: Money },
  cancelledOn: string,
): Money {
  const from = period.from > cancelledOn ? period.from : cancelledOn;
  if (from >= period.to || period.days <= 0) return Money.zero();
  const left = BigInt(days360(from, period.to));
  return Money.ofCents(divideRoundingHalfUp(period.charged.cents * left, BigInt(period.days)));
}

/** Where a debt stands before or beside the courts, as administration keeps track of it. */
export const CASE_STAGES = ["verbal", "document", "trial", "frozen"] as const;
export type CaseStage = (typeof CASE_STAGES)[number];
