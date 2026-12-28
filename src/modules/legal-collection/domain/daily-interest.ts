import {
  addDays,
  bolivianAmount,
  splitDebt,
  type InterestEntry,
} from "@/modules/collections/domain/interest";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { divideRoundingHalfUp } from "@/shared/domain/rounding";

// Interest of legal collection, by the day (D74). It reproduces administration's spreadsheet:
// capital × monthly rate × days ÷ 30, with months of 30 days, simple and on capital only.

/** Days from one date to another with months of 30 days: the 31st counts as the 30th (30/360). */
export function days360(from: string, to: string): number {
  const position = (isoDate: string) => {
    const [year, month, day] = isoDate.split("-").map(Number) as [number, number, number];
    return year * 360 + month * 30 + Math.min(day, 30);
  };
  return position(to) - position(from);
}

/** Hundredths of a percent: "3" is 300, "2.5" is 250. */
function basisPoints(ratePercent: string): bigint {
  const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(ratePercent.trim());
  if (!match) throw new DomainError("VALIDATION_FAILED", { fieldErrors: { ratePercent: ["invalid"] } });
  return BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

/** Days that ran on the same capital, and the interest they gave. */
export type InterestPeriod = { from: string; to: string; days: number; base: Money; amount: Money };

/**
 * The interest of consecutive periods. It is rounded once, on the running total, so the periods add
 * up to what the whole stretch gives and splitting it never gains or loses a cent.
 */
export function periodInterest(
  periods: readonly Omit<InterestPeriod, "days" | "amount">[],
  ratePercent: string,
): InterestPeriod[] {
  const rate = basisPoints(ratePercent);
  let running = 0n;
  let charged = 0n;
  return periods.map((period) => {
    const days = days360(period.from, period.to);
    running += period.base.cents * rate * BigInt(days);
    const total = divideRoundingHalfUp(running, 300_000n);
    const amount = Money.ofCents(total - charged);
    charged = total;
    return { ...period, days, amount };
  });
}

/**
 * The interest that ran on a campaign from one day to another, one period per capital owed. Capital
 * is what was owed the day the case opened, for the days before it too: the debts it takes in were
 * typed or imported as one balance, not as they built up. From then on each payment starts a new
 * period on the capital it left.
 */
export function interestRun(input: {
  /** The customer's standing entries in the campaign, in the order they happened. */
  entries: readonly InterestEntry[];
  openedOn: string;
  from: string;
  to: string;
  ratePercent: string;
  capitalFirstOn?: (date: string) => boolean;
}): InterestPeriod[] {
  const { entries, openedOn, from, to } = input;
  if (from >= to) return [];
  const capitalOn = (day: string) => {
    const { capital } = splitDebt(entries, day > openedOn ? day : openedOn, input.capitalFirstOn);
    return capital.isPositive() ? capital : Money.zero();
  };
  const starts = [
    from,
    ...new Set(
      entries.map((entry) => entry.date).filter((date) => date > openedOn && date > from && date < to),
    ),
  ].toSorted();
  const periods: { from: string; to: string; base: Money }[] = [];
  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? to;
    const base = capitalOn(start);
    const last = periods.at(-1);
    if (last && last.base.equals(base)) last.to = end;
    else periods.push({ from: start, to: end, base });
  });
  return periodInterest(periods, input.ratePercent).filter((period) => period.base.isPositive());
}

export const totalInterest = (periods: readonly { amount: Money }[]) =>
  Money.sum(periods.map((period) => period.amount));

export const totalDays = (periods: readonly { days: number }[]) =>
  periods.reduce((days, period) => days + period.days, 0);

/** The day a campaign's interest starts unless another is given: the day after it falls due. */
export const defaultInterestStart = (dueOn: string) => addDays(dueOn, 1);

/** The latest of some days, for what is already covered. */
export const latestDay = (...days: (string | null | undefined)[]): string =>
  days
    .filter((day): day is string => Boolean(day))
    .toSorted()
    .at(-1)!;

/** "3.00" as "3", "2.50" as "2,5". */
export const rateText = (ratePercent: string) =>
  ratePercent
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
    .replace(".", ",");

const dmy = (isoDate: string) => isoDate.split("-").toReversed().join("/");

/** "3 % mensual del 14/05/2026 al 31/10/2026 (166 días) sobre US$ 6.644,09", the reason a charge carries. */
export function interestReason(periods: readonly InterestPeriod[], ratePercent: string): string {
  const rate = rateText(ratePercent);
  const first = periods[0];
  const last = periods.at(-1);
  if (!first || !last) return `${rate} % mensual`;
  const days = totalDays(periods);
  const base = periods.length === 1 ? ` sobre US$ ${bolivianAmount(first.base)}` : "";
  return `${rate} % mensual del ${dmy(first.from)} al ${dmy(last.to)} (${days} ${days === 1 ? "día" : "días"})${base}`;
}

/** The rate a debt due by 30 June 2026 keeps: administration still honors it for those (24 December 2026). */
export const OLD_DEBT_RATE = "6.96";
export const OLD_DEBT_UNTIL = "2026-06-30";

export type DefaultRates = {
  oldDebts: string;
  oldDebtsUntil: string;
  /** The rate in force today; null while none was recorded. */
  inForce: string | null;
};

/** The rate a case gets unless administration sets another: the old one if every debt is that old. */
export function defaultExchangeRate(dueDates: readonly string[], rates: DefaultRates): string {
  const isOld = dueDates.length === 0 || dueDates.every((dueOn) => dueOn <= rates.oldDebtsUntil);
  return isOld ? rates.oldDebts : (rates.inForce ?? rates.oldDebts);
}
