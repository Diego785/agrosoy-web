import { describe, expect, it } from "vitest";
import type { LedgerKind } from "@/modules/receivables/domain/ledger";
import { Money } from "@/shared/domain/money";
import {
  addDays,
  agreementOn,
  firstMonthFrom,
  interestAmount,
  interestProposals,
  interestReason,
  lastDayOf,
  monthName,
  monthInAgreement,
  proposalKey,
  splitDebt,
  type InterestEntry,
  type InterestSettings,
} from "./interest";

const winter = { id: "w26", dueOn: "2026-11-30" };
const summer = { id: "s26", dueOn: "2027-05-31" };
const settings: InterestSettings = { ratePercent: "3", graceDays: 30, startsOn: "2026-11-01" };
let nextId = 0;
const entry = (
  campaignId: string,
  date: string,
  amount: string,
  options: { kind?: LedgerKind; isInterest?: boolean; reverses?: string; id?: string } = {},
): InterestEntry => ({
  id: options.id ?? `e${++nextId}`,
  customerId: "roberto",
  campaignId,
  date,
  kind: options.kind ?? (options.isInterest ? "charge" : amount.startsWith("-") ? "payment" : "delivery"),
  amount: Money.parse(amount),
  isInterest: options.isInterest ?? false,
  reversesEntryId: options.reverses ?? null,
});

function propose(entries: InterestEntry[], today: string, overrides: object = {}) {
  return interestProposals({
    campaigns: [winter, summer],
    entries,
    extensionOf: () => undefined,
    decided: new Set(),
    settings,
    today,
    ...overrides,
  }).map((proposal) => [
    proposal.campaignId,
    proposal.month,
    proposal.base.toDecimalString(),
    proposal.amount.toDecimalString(),
  ]);
}

const decidedOf = (...months: string[]) =>
  new Set(months.map((month) => proposalKey({ customerId: "roberto", campaignId: "w26", month })));

describe("late-payment interest, month by month (D38)", () => {
  it("computes the rate on the base, rounded to the cent, and walks the calendar", () => {
    expect(interestAmount(Money.parse("2200"), "3").toDecimalString()).toBe("66.00");
    expect(interestAmount(Money.parse("1234.56"), "2.5").toDecimalString()).toBe("30.86");
    expect(addDays("2026-11-30", 15)).toBe("2026-12-15");
    expect(lastDayOf("2027-02")).toBe("2027-02-28");
    expect(lastDayOf("2026-12")).toBe("2026-12-31");
    expect(firstMonthFrom("2026-12-31")).toBe("2027-01");
    expect(firstMonthFrom("2026-12-01")).toBe("2026-12");
    expect(monthName("2027-01")).toBe("enero de 2027");
  });

  it("leaves December free with 30 days' grace and proposes January once it has ended", () => {
    const entries = [entry("w26", "2026-05-10", "10000")];
    expect(propose(entries, "2027-01-31")).toEqual([]);
    expect(propose(entries, "2027-02-01")).toEqual([["w26", "2027-01", "10000.00", "300.00"]]);
  });

  it("charges December too without grace days", () => {
    const entries = [entry("w26", "2026-05-10", "10000")];
    const noGrace = { settings: { ...settings, graceDays: 0 } };
    expect(propose(entries, "2027-01-01", noGrace)).toEqual([["w26", "2026-12", "10000.00", "300.00"]]);
  });

  it("follows a partial payment: interest first, then capital, and the next month on what is left", () => {
    // Administration's example: US$ 10.000; January charged; US$ 4.000 paid on 10 February.
    const entries = [
      entry("w26", "2026-05-10", "10000"),
      entry("w26", "2027-01-31", "300", { isInterest: true }),
      entry("w26", "2027-02-10", "-4000"),
    ];
    expect(propose(entries, "2027-03-01", { decided: decidedOf("2027-01") })).toEqual([
      ["w26", "2027-02", "6300.00", "189.00"],
    ]);
  });

  it("lists every month nobody reviewed, each counting the ones before it as charged", () => {
    const entries = [entry("w26", "2026-05-10", "1000"), entry("w26", "2027-02-10", "-100")];
    // February's payment covers January's 30 first, so 70 goes to capital.
    expect(propose(entries, "2027-04-01")).toEqual([
      ["w26", "2027-01", "1000.00", "30.00"],
      ["w26", "2027-02", "930.00", "27.90"],
      ["w26", "2027-03", "930.00", "27.90"],
    ]);
  });

  it("never proposes a decided month again, even when the due date moves afterwards", () => {
    const entries = [entry("w26", "2026-05-10", "1000")];
    const decided = decidedOf("2027-01");
    expect(propose(entries, "2027-02-15", { decided })).toEqual([]);
    expect(propose(entries, "2027-02-15", { decided, extensionOf: () => "2026-12-15" })).toEqual([]);
  });

  it("charges a month only if it ends with debt: paying in full on 15 May leaves May out", () => {
    const entries = [entry("w26", "2026-05-10", "1000"), entry("w26", "2027-05-15", "-2000")];
    expect(propose(entries, "2027-06-01").map(([, month]) => month)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
    ]);
  });

  it("waits for a customer's extension, then the grace days", () => {
    const entries = [entry("w26", "2026-05-10", "1000")];
    // Extended to 31 December: January is free, February is the first month.
    expect(propose(entries, "2027-02-01", { extensionOf: () => "2026-12-31" })).toEqual([]);
    expect(propose(entries, "2027-03-01", { extensionOf: () => "2026-12-31" })).toEqual([
      ["w26", "2027-02", "1000.00", "30.00"],
    ]);
  });

  it("proposes nothing for a campaign paid in full or in the customer's favor", () => {
    expect(
      propose([entry("w26", "2026-05-10", "100"), entry("w26", "2026-06-01", "-300")], "2027-02-01"),
    ).toEqual([]);
  });

  it("leaves voided documents out of the base, even when the void came later", () => {
    const entries = [
      entry("w26", "2026-05-10", "1000"),
      entry("w26", "2026-06-10", "500", { id: "wrong-note" }),
      entry("w26", "2027-01-20", "-500", { kind: "delivery", reverses: "wrong-note" }),
    ];
    expect(propose(entries, "2027-02-01")).toEqual([["w26", "2027-01", "1000.00", "30.00"]]);
  });

  it("proposes nothing for months before the day interest starts, or until that day is set", () => {
    const entries = [entry("w26", "2026-05-10", "1000")];
    expect(propose(entries, "2027-03-01", { settings: { ...settings, startsOn: "2027-02-01" } })).toEqual([
      ["w26", "2027-02", "1000.00", "30.00"],
    ]);
    expect(propose(entries, "2027-03-01", { settings: { ...settings, startsOn: null } })).toEqual([]);
  });

  it("explains the charge with the rate, the month and the base", () => {
    const proposal = {
      customerId: "roberto",
      campaignId: "w26",
      month: "2027-01",
      interestDate: "2027-01-31",
      base: Money.parse("1234567.5"),
      amount: Money.parse("37037.03"),
    };
    expect(interestReason(proposal, "2.5")).toBe("2,5 % por mora de enero de 2027 sobre US$ 1.234.567,50");
  });
});

describe("payments cover interest first (D45)", () => {
  it("splits each payment between the interest owed at the time and capital", () => {
    const entries = [
      entry("w26", "2026-05-10", "200"),
      entry("w26", "2027-01-31", "50", { isInterest: true }),
      entry("w26", "2027-02-10", "-100", { id: "pay" }),
    ];
    const split = splitDebt(entries);
    expect(split.capital.toDecimalString()).toBe("150.00");
    expect(split.interest.toDecimalString()).toBe("0.00");
    expect(split.payments.get("pay")?.toInterest.toDecimalString()).toBe("50.00");
    expect(split.payments.get("pay")?.toCapital.toDecimalString()).toBe("50.00");
  });

  it("lowers interest with a discount on it, and capital, with the months after it, with one on capital (D49)", () => {
    // Liz's example: US$ 300 of interest, half of it discounted, then a payment.
    const owed = [
      entry("w26", "2026-05-10", "10000"),
      entry("w26", "2027-01-31", "300", { isInterest: true }),
    ];
    const onInterest = [
      ...owed,
      entry("w26", "2027-02-05", "-150", { kind: "charge", isInterest: true }),
      entry("w26", "2027-02-10", "-1000", { id: "pay" }),
    ];
    const split = splitDebt(onInterest);
    expect(split.payments.get("pay")?.toInterest.toDecimalString()).toBe("150.00");
    expect(split.capital.toDecimalString()).toBe("9150.00");
    expect(split.interest.toDecimalString()).toBe("0.00");
    // The interest discount leaves February's base alone; one on capital lowers it.
    const decided = decidedOf("2027-01");
    expect(propose(onInterest.slice(0, 3), "2027-03-01", { decided })).toEqual([
      ["w26", "2027-02", "10000.00", "300.00"],
    ]);
    const onCapital = [...owed, entry("w26", "2027-02-05", "-1000", { kind: "charge" })];
    expect(propose(onCapital, "2027-03-01", { decided })).toEqual([["w26", "2027-02", "9000.00", "270.00"]]);
  });

  it("sends a payment made before any interest to capital, and returns never to interest", () => {
    const entries = [
      entry("w26", "2026-05-10", "200"),
      entry("w26", "2026-12-01", "-50", { id: "early" }),
      entry("w26", "2027-01-31", "30", { isInterest: true }),
      entry("w26", "2027-02-01", "-20", { kind: "return" }),
    ];
    const split = splitDebt(entries);
    expect(split.payments.get("early")?.toInterest.toDecimalString()).toBe("0.00");
    expect(split.capital.toDecimalString()).toBe("130.00");
    expect(split.interest.toDecimalString()).toBe("30.00");
    expect(splitDebt(entries, "2027-01-15").capital.toDecimalString()).toBe("150.00");
  });
});

describe("payment agreements of legal cases (D69)", () => {
  const agreement = {
    customerId: "roberto",
    campaignId: "w26",
    from: "2027-02-01",
    until: null,
    coversThrough: null,
  };

  it("covers capital first with the payments made under the agreement, interest first before it", () => {
    const entries = [
      entry("w26", "2026-10-01", "1000"),
      entry("w26", "2027-01-31", "30", { isInterest: true }),
      entry("w26", "2027-01-31", "-100", { id: "before" }),
      entry("w26", "2027-02-10", "40", { isInterest: true }),
      entry("w26", "2027-02-15", "-500", { id: "under" }),
    ];
    const split = splitDebt(entries, undefined, agreementOn([agreement], "roberto", "w26"));
    expect(split.payments.get("before")?.toInterest.toDecimalString()).toBe("30.00");
    expect(split.payments.get("under")?.toCapital.toDecimalString()).toBe("500.00");
    expect(split.capital.toDecimalString()).toBe("430.00");
    expect(split.interest.toDecimalString()).toBe("40.00");
  });

  it("sends what is over the capital to interest, and what is over both to money in favor", () => {
    const entries = [
      entry("w26", "2026-10-01", "100"),
      entry("w26", "2027-01-31", "20", { isInterest: true }),
      entry("w26", "2027-03-01", "-150", { id: "big" }),
    ];
    const split = splitDebt(entries, undefined, agreementOn([agreement], "roberto", "w26"));
    expect(split.payments.get("big")?.toInterest.toDecimalString()).toBe("20.00");
    expect(split.capital.toDecimalString()).toBe("-30.00");
  });

  it("proposes no interest for the months an agreement covers, and again from the month after it is cancelled", () => {
    const entries = [entry("w26", "2026-10-01", "1000")];
    const covered = { ...agreement, from: "2027-02-10", until: "2027-04-20" };
    expect(propose(entries, "2027-07-01", { agreements: [covered] }).map(([, month]) => month)).toEqual([
      "2027-01",
      "2027-05",
      "2027-06",
    ]);
  });

  it("covers the months charged ahead, up to the month of the last capital installment", () => {
    const entries = [entry("w26", "2026-10-01", "1000")];
    const ahead = { ...agreement, from: "2027-02-10", coversThrough: "2027-04" };
    expect(propose(entries, "2027-07-01", { agreements: [ahead] }).map(([, month]) => month)).toEqual([
      "2027-01",
      "2027-05",
      "2027-06",
    ]);
  });

  it("knows the window of each customer and campaign apart", () => {
    const inForce = agreementOn([agreement], "roberto", "w26");
    expect([inForce("2027-01-31"), inForce("2027-02-01")]).toEqual([false, true]);
    expect(agreementOn([agreement], "roberto", "s26")("2027-03-01")).toBe(false);
    const month = monthInAgreement([{ ...agreement, until: "2027-03-01" }], "roberto", "w26");
    expect(["2027-01", "2027-02", "2027-03"].map(month)).toEqual([false, true, false]);
  });
});
