import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { divideRoundingHalfUp } from "@/shared/domain/rounding";
import { bolivianAmount, type DebtSplit } from "./interest";
import type { DiscountConcept } from "./payment";

/** What a discount lowers (D49): the interest owed, or the capital. */
export const DISCOUNT_TARGETS = ["interest", "capital"] as const;
export type DiscountTarget = (typeof DISCOUNT_TARGETS)[number];

export function discountConcept(on: DiscountTarget): DiscountConcept {
  return on === "interest" ? "interest_discount" : "capital_discount";
}

/** Hundredths of a percent from "50", "12.5" or "12,5", between 0.01 and 100; null when it isn't one. */
export function percentBasisPoints(percent: string): bigint | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(percent.trim());
  if (!match) return null;
  const points = BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return points > 0n && points <= 10_000n ? points : null;
}

/** The percent of an amount, rounded half up to the cent. */
export function percentOf(amount: Money, percent: string): Money {
  const points = percentBasisPoints(percent);
  if (points === null) throw new DomainError("VALIDATION_FAILED", { fieldErrors: { value: ["invalid"] } });
  return Money.ofCents(divideRoundingHalfUp(amount.cents * points, 10_000n));
}

/** The most a discount can take off on its day: the interest or the capital owed then, never below zero. */
export function discountable(split: Pick<DebtSplit, "capital" | "interest">, on: DiscountTarget): Money {
  const owed = on === "interest" ? split.interest : split.capital;
  return owed.isPositive() ? owed : Money.zero();
}

/** "50 % de US$ 300,00": what a discount given as a percent was worked out from, kept in its reason. */
export function percentReason(percent: string, owed: Money): string {
  const points = percentBasisPoints(percent);
  if (points === null) throw new DomainError("VALIDATION_FAILED", { fieldErrors: { value: ["invalid"] } });
  const whole = points / 100n;
  const hundredths = points % 100n;
  const rate =
    hundredths === 0n ? `${whole}` : `${whole},${String(hundredths).padStart(2, "0").replace(/0$/, "")}`;
  return `${rate} % de US$ ${bolivianAmount(owed)}`;
}
