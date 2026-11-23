import { describe, expect, it } from "vitest";
import { Money } from "@/shared/domain/money";
import { discountable, discountConcept, percentBasisPoints, percentOf, percentReason } from "./discount";
import { chargeRecord } from "./payment";

const usd = (value: string) => Money.parse(value);

describe("discounts on what a customer owes (D49)", () => {
  it("reads a percent between 0,01 and 100, with a point or a comma", () => {
    expect(percentBasisPoints("50")).toBe(5000n);
    expect(percentBasisPoints("12,5")).toBe(1250n);
    expect(percentBasisPoints("0.01")).toBe(1n);
    expect(percentBasisPoints("100")).toBe(10000n);
    for (const invalid of ["0", "100.01", "150", "-5", "abc", "12.345", ""]) {
      expect(percentBasisPoints(invalid)).toBeNull();
    }
  });

  it("works out the percent of what is owed, rounded half up to the cent", () => {
    expect(percentOf(usd("300"), "50").toDecimalString()).toBe("150.00");
    expect(percentOf(usd("10.01"), "50").toDecimalString()).toBe("5.01");
    expect(percentOf(usd("300"), "100").toDecimalString()).toBe("300.00");
    expect(() => percentOf(usd("300"), "120")).toThrow();
  });

  it("keeps where a percent came from in the reason", () => {
    expect(percentReason("50", usd("300"))).toBe("50 % de US$ 300,00");
    expect(percentReason("12.5", usd("1234.5"))).toBe("12,5 % de US$ 1.234,50");
    expect(percentReason("7,05", usd("1000"))).toBe("7,05 % de US$ 1.000,00");
  });

  it("takes off at most the interest or the capital owed, never money in favor", () => {
    const split = { capital: usd("2200"), interest: usd("300") };
    expect(discountable(split, "interest").toDecimalString()).toBe("300.00");
    expect(discountable(split, "capital").toDecimalString()).toBe("2200.00");
    expect(discountable({ capital: usd("-50"), interest: Money.zero() }, "capital").isZero()).toBe(true);
  });

  it("only ever lowers the debt", () => {
    const discount = {
      chargeDate: "2026-12-15",
      customerId: "roberto",
      campaignId: "w26",
      concept: discountConcept("interest"),
      amount: usd("150"),
      reason: "Pagó todo su saldo",
    };
    expect(chargeRecord({ ...discount, direction: "credit" }).concept).toBe("interest_discount");
    expect(() => chargeRecord({ ...discount, direction: "debit" })).toThrow();
    expect(discountConcept("capital")).toBe("capital_discount");
  });
});
