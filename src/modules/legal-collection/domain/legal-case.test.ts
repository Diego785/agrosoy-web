import { describe, expect, it } from "vitest";
import { Money } from "@/shared/domain/money";
import {
  addMonths,
  agreementInterest,
  agreementTerms,
  caseStatus,
  givenBackOf,
  installmentProgress,
  interestAdjustments,
  isFullyPaid,
  monthlyInstallments,
  proportionalShares,
  type Installment,
} from "./legal-case";

const usd = (value: string) => Money.parse(value);
const installment = (dueOn: string, kind: Installment["kind"], amount: string): Installment => ({
  dueOn,
  kind,
  amount: usd(amount),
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
  const campaign = (campaignId: string, capital: string, interestFrom = "2026-01-01") => ({
    campaignId,
    capital: usd(capital),
    interestFrom,
    interestUntil: null as string | null,
  });
  const rows = (periods: ReturnType<typeof agreementInterest>) =>
    periods.map((row) => [
      row.campaignId,
      row.from,
      row.to,
      row.days,
      row.base.toDecimalString(),
      row.amount.toDecimalString(),
    ]);

  it("runs by the day up to the last capital installment, as administration's example", () => {
    // Agreed on 4 December, US$ 1.000 of capital paid on 31 May: 176 days at 3 % a month.
    const periods = agreementInterest({
      agreedOn: "2026-12-04",
      campaigns: [campaign("w25", "1000")],
      installments: [
        installment("2027-05-31", "capital", "1000"),
        installment("2027-08-31", "interest", "280"),
      ],
      ratePercent: "3",
    });
    expect(rows(periods)).toEqual([["w25", "2026-12-04", "2027-05-31", 176, "1000.00", "176.00"]]);
  });

  it("works each stretch out on the capital the schedule still has pending", () => {
    const periods = agreementInterest({
      agreedOn: "2026-12-05",
      campaigns: [campaign("w25", "10000")],
      installments: [
        installment("2027-01-05", "capital", "5000"),
        installment("2027-02-05", "capital", "5000"),
      ],
      ratePercent: "3",
    });
    expect(rows(periods)).toEqual([
      ["w25", "2026-12-05", "2027-01-05", 30, "10000.00", "300.00"],
      ["w25", "2027-01-05", "2027-02-05", 30, "5000.00", "150.00"],
    ]);
  });

  it("fills the oldest campaign's capital first, and leaves out days already charged or closed", () => {
    const periods = agreementInterest({
      agreedOn: "2026-12-05",
      campaigns: [
        campaign("w24", "1000"),
        campaign("w25", "1000", "2026-12-20"),
        { ...campaign("s25", "500"), interestUntil: "2026-12-05" },
      ],
      installments: [
        installment("2027-01-05", "capital", "1000"),
        installment("2027-02-05", "capital", "1500"),
      ],
      ratePercent: "3",
    });
    expect(rows(periods)).toEqual([
      ["w24", "2026-12-05", "2027-01-05", 30, "1000.00", "30.00"],
      ["w25", "2026-12-20", "2027-01-05", 15, "1000.00", "15.00"],
      ["w25", "2027-01-05", "2027-02-05", 30, "1000.00", "30.00"],
    ]);
  });

  it("spreads another figure over the periods in proportion, to the cent", () => {
    const shares = proportionalShares(usd("100"), [usd("300"), usd("300"), usd("150")]);
    expect(shares.map((share) => share.toDecimalString())).toEqual(["40.00", "40.00", "20.00"]);
    const odd = proportionalShares(usd("10"), [usd("1"), usd("1"), usd("1")]);
    expect(odd.map((share) => share.toDecimalString())).toEqual(["3.34", "3.33", "3.33"]);
  });

  it("gives back the days still to come when it is cancelled", () => {
    const period = { from: "2027-01-05", to: "2027-02-05", days: 30, charged: usd("150") };
    expect(givenBackOf(period, "2027-01-20").toDecimalString()).toBe("75.00");
    expect(givenBackOf(period, "2026-12-20").toDecimalString()).toBe("150.00");
    expect(givenBackOf(period, "2027-02-05").toDecimalString()).toBe("0.00");
  });
});
