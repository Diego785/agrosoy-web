import { describe, expect, it } from "vitest";
import type { InterestEntry } from "@/modules/collections/domain/interest";
import { Money } from "@/shared/domain/money";
import {
  addMonths,
  agreementInterestMonths,
  agreementTerms,
  caseStatus,
  installmentProgress,
  interestAdjustments,
  isFullyPaid,
  monthlyInstallments,
  monthsGivenBack,
  pastInterestMonths,
  pastInterestReason,
  proportionalShares,
  type Installment,
} from "./legal-case";

const usd = (value: string) => Money.parse(value);
let nextId = 0;
const entry = (date: string, amount: string, isInterest = false): InterestEntry => ({
  id: `e${++nextId}`,
  customerId: "c1",
  campaignId: "w25",
  date,
  kind: isInterest ? "charge" : amount.startsWith("-") ? "payment" : "delivery",
  amount: usd(amount),
  isInterest,
  reversesEntryId: null,
});
const installment = (dueOn: string, kind: Installment["kind"], amount: string): Installment => ({
  dueOn,
  kind,
  amount: usd(amount),
});

describe("past interest of an overdue campaign (D74)", () => {
  const settings = { ratePercent: "3", graceDays: 30 };
  const months = (
    entries: InterestEntry[],
    options: Partial<Parameters<typeof pastInterestMonths>[0]> = {},
  ) =>
    pastInterestMonths({
      entries,
      dueOn: "2025-11-30",
      settings,
      decided: new Set(),
      covered: () => false,
      today: "2026-12-10",
      ...options,
    });

  it("counts every month that ended with capital owed, from the first whole month after the grace days", () => {
    const result = months([entry("2025-07-01", "5000")]);
    expect(result.map((month) => month.month)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(Money.sum(result.map((month) => month.amount)).toDecimalString()).toBe("1650.00");
    expect(pastInterestReason(result, "3")).toBe("3 % por mora de enero a noviembre de 2026 (11 meses)");
  });

  it("works each month out on the capital left at its end, and skips months decided or under an agreement", () => {
    const result = months([entry("2025-07-01", "5000"), entry("2026-03-15", "-2000")], {
      decided: new Set(["2026-01"]),
      covered: (month) => month >= "2026-06",
      today: "2026-08-01",
    });
    expect(
      result.map((month) => [month.month, month.base.toDecimalString(), month.amount.toDecimalString()]),
    ).toEqual([
      ["2026-02", "5000.00", "150.00"],
      ["2026-03", "3000.00", "90.00"],
      ["2026-04", "3000.00", "90.00"],
      ["2026-05", "3000.00", "90.00"],
    ]);
  });

  it("leaves out interest charged earlier from the base, and names a single month with its base", () => {
    const result = months([entry("2025-07-01", "1000"), entry("2025-12-31", "50", true)], {
      today: "2026-02-01",
    });
    expect(result.map((month) => month.base.toDecimalString())).toEqual(["1000.00"]);
    expect(pastInterestReason(result, "3")).toBe("3 % por mora de enero de 2026 sobre US$ 1.000,00");
  });
});

describe("payment agreements (D74)", () => {
  const terms = (installments: Installment[], interest = "3000") =>
    agreementTerms({ agreedOn: "2027-01-10", capital: usd("20000"), interest: usd(interest), installments });

  it("accepts installments that add up to the capital and the interest, sorted by day", () => {
    const result = terms([
      installment("2027-04-15", "interest", "1500"),
      installment("2027-01-15", "capital", "20000"),
      installment("2027-07-15", "interest", "1500"),
    ]);
    expect(result.installments.map((item) => [item.dueOn, item.kind])).toEqual([
      ["2027-01-15", "capital"],
      ["2027-04-15", "interest"],
      ["2027-07-15", "interest"],
    ]);
  });

  it("rejects installments that don't add up, are dated before the agreement, or are empty", () => {
    expect(() =>
      terms([installment("2027-01-15", "capital", "19000"), installment("2027-04-15", "interest", "3000")]),
    ).toThrow(
      expect.objectContaining({
        details: { fieldErrors: { installments: [expect.stringContaining("US$ 19000.00")] } },
      }),
    );
    expect(() => terms([installment("2027-01-15", "capital", "20000")])).toThrow();
    expect(() => terms([installment("2027-01-05", "capital", "20000")], "0")).toThrow();
    expect(() => terms([], "0")).toThrow();
    expect(terms([installment("2027-01-15", "capital", "20000")], "0").installments).toHaveLength(1);
  });

  it("fills capital and interest installments in date order with what was paid since the agreement", () => {
    const installments = [
      installment("2027-01-15", "capital", "20000"),
      installment("2027-04-15", "interest", "1000"),
      installment("2027-07-15", "interest", "1000"),
      installment("2028-01-15", "interest", "1000"),
    ];
    const progress = installmentProgress(
      installments,
      { capital: usd("12000"), interest: usd("0") },
      "2027-02-01",
    );
    expect(progress.map((item) => [item.status, item.paid.toDecimalString()])).toEqual([
      ["overdue", "12000.00"],
      ["pending", "0.00"],
      ["pending", "0.00"],
      ["pending", "0.00"],
    ]);
    const later = installmentProgress(
      installments,
      { capital: usd("20000"), interest: usd("1500") },
      "2027-05-01",
    );
    expect(later.map((item) => item.status)).toEqual(["paid", "paid", "partial", "pending"]);
    const done = installmentProgress(
      installments,
      { capital: usd("20000"), interest: usd("3000") },
      "2028-02-01",
    );
    expect(isFullyPaid(done)).toBe(true);
  });

  it("adjusts the interest owed to the figure agreed, taking a lower one off campaign by campaign", () => {
    const owed = [
      { campaignId: "w24", interest: usd("800") },
      { campaignId: "w25", interest: usd("500") },
    ];
    const asRows = (rows: ReturnType<typeof interestAdjustments>) =>
      rows.map((row) => [row.campaignId, row.direction, row.amount.toDecimalString()]);
    expect(asRows(interestAdjustments(owed, usd("1000")))).toEqual([["w24", "credit", "300.00"]]);
    expect(asRows(interestAdjustments(owed, usd("200")))).toEqual([
      ["w24", "credit", "800.00"],
      ["w25", "credit", "300.00"],
    ]);
    expect(asRows(interestAdjustments(owed, usd("1500")))).toEqual([["w24", "debit", "200.00"]]);
    expect(interestAdjustments(owed, usd("1300"))).toEqual([]);
  });

  it("tells where the case stands", () => {
    expect(caseStatus({ closedOn: null, agreement: null })).toBe("in_progress");
    expect(caseStatus({ closedOn: null, agreement: { status: "active", fullyPaid: false } })).toBe(
      "agreement",
    );
    expect(caseStatus({ closedOn: null, agreement: { status: "active", fullyPaid: true } })).toBe("settled");
    expect(caseStatus({ closedOn: null, agreement: { status: "cancelled", fullyPaid: false } })).toBe(
      "defaulted",
    );
    expect(caseStatus({ closedOn: "2027-03-01", agreement: null })).toBe("settled");
  });
});

describe("monthly installments", () => {
  it("keeps the day, or the month's last day when it is shorter", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-11-15", 2)).toBe("2028-01-15");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
  });

  it("splits the total in equal amounts, the leftover cents on the last one", () => {
    const installments = monthlyInstallments({
      total: Money.parse("1000"),
      count: 3,
      firstDueOn: "2027-01-10",
      kind: "capital",
    });
    expect(installments.map((item) => [item.dueOn, item.amount.toDecimalString()])).toEqual([
      ["2027-01-10", "333.33"],
      ["2027-02-10", "333.33"],
      ["2027-03-10", "333.34"],
    ]);
  });

  it("gives nothing for a total of zero", () => {
    expect(
      monthlyInstallments({ total: Money.zero(), count: 3, firstDueOn: "2027-01-10", kind: "interest" }),
    ).toEqual([]);
  });
});

describe("interest an agreement charges ahead (D74)", () => {
  const rows = (months: ReturnType<typeof agreementInterestMonths>) =>
    months.map((row) => [row.month, row.base.toDecimalString(), row.amount.toDecimalString()]);

  it("charges each month up to the last capital installment, as administration's example", () => {
    // Agreed on 4 December, US$ 1.000 of capital paid on 31 May: December to May, 6 × US$ 30.
    const months = agreementInterestMonths({
      agreedOn: "2026-12-04",
      capital: usd("1000"),
      installments: [
        installment("2027-05-31", "capital", "1000"),
        installment("2027-08-31", "interest", "280"),
      ],
      ratePercent: "3",
    });
    expect(months).toHaveLength(6);
    expect(Money.sum(months.map((row) => row.amount)).toDecimalString()).toBe("180.00");
  });

  it("works each month out on the capital the schedule still has pending when it begins", () => {
    const months = agreementInterestMonths({
      agreedOn: "2026-12-05",
      capital: usd("10000"),
      installments: [
        installment("2027-01-05", "capital", "5000"),
        installment("2027-02-05", "capital", "5000"),
      ],
      ratePercent: "3",
    });
    expect(rows(months)).toEqual([
      ["2026-12", "10000.00", "300.00"],
      ["2027-01", "10000.00", "300.00"],
      ["2027-02", "5000.00", "150.00"],
    ]);
  });

  it("skips the months already charged", () => {
    const months = agreementInterestMonths({
      agreedOn: "2026-11-28",
      capital: usd("1000"),
      installments: [installment("2027-01-31", "capital", "1000")],
      ratePercent: "3",
      skip: (month) => month === "2026-11",
    });
    expect(months.map((row) => row.month)).toEqual(["2026-12", "2027-01"]);
  });

  it("spreads another figure over the months in proportion, to the cent", () => {
    const shares = proportionalShares(usd("100"), [usd("300"), usd("300"), usd("150")]);
    expect(shares.map((share) => share.toDecimalString())).toEqual(["40.00", "40.00", "20.00"]);
    const odd = proportionalShares(usd("10"), [usd("1"), usd("1"), usd("1")]);
    expect(odd.map((share) => share.toDecimalString())).toEqual(["3.34", "3.33", "3.33"]);
  });

  it("gives back the months from the first whole month after a cancellation", () => {
    const months = ["2026-12", "2027-01", "2027-02", "2027-03"].map((month) => ({ month }));
    expect(monthsGivenBack(months, "2027-01-20").map((row) => row.month)).toEqual(["2027-02", "2027-03"]);
    expect(monthsGivenBack(months, "2027-01-01").map((row) => row.month)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
  });
});
