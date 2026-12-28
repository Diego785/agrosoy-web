import { describe, expect, it } from "vitest";
import type { InterestEntry } from "@/modules/collections/domain/interest";
import { Money } from "@/shared/domain/money";
import {
  days360,
  interestReason,
  interestRun,
  periodInterest,
  totalDays,
  totalInterest,
} from "./daily-interest";

const usd = (value: string) => Money.parse(value);
let nextId = 0;
const entry = (date: string, amount: string, isInterest = false): InterestEntry => ({
  id: `e${++nextId}`,
  customerId: "c1",
  campaignId: "s24",
  date,
  kind: isInterest ? "charge" : amount.startsWith("-") ? "payment" : "opening_balance",
  amount: usd(amount),
  isInterest,
  reversesEntryId: null,
});
const run = (entries: InterestEntry[], from: string, to: string, openedOn = "2026-12-24") =>
  interestRun({ entries, openedOn, from, to, ratePercent: "3" });
const figures = (periods: ReturnType<typeof run>) =>
  periods.map((period) => [
    period.from,
    period.to,
    period.days,
    period.base.toDecimalString(),
    period.amount.toDecimalString(),
  ]);

describe("interest by the day (D74)", () => {
  // The three accounts administration worked out in its own spreadsheet.
  it.each([
    ["6644.09", "2026-05-14", "2026-10-31", 166, "1102.92"],
    ["646.53", "2025-05-21", "2026-12-24", 573, "370.46"],
    ["15030.00", "2024-06-01", "2026-12-24", 923, "13872.69"],
  ])("gives the spreadsheet's figure for US$ %s from %s to %s", (capital, from, to, days, interest) => {
    const periods = run([entry("2024-05-31", capital)], from, to);
    expect(totalDays(periods)).toBe(days);
    expect(totalInterest(periods).toDecimalString()).toBe(interest);
  });

  it("counts months of 30 days, the 31st as the 30th", () => {
    expect(days360("2026-01-31", "2026-02-28")).toBe(28);
    expect(days360("2026-01-30", "2026-01-31")).toBe(0);
    expect(days360("2026-12-04", "2027-05-31")).toBe(176);
    expect(days360("2025-11-30", "2026-11-30")).toBe(360);
  });

  it("starts again on the capital a payment left", () => {
    const entries = [entry("2026-01-01", "10000"), entry("2026-11-10", "-4000")];
    expect(figures(run(entries, "2026-10-10", "2026-12-10", "2026-10-15"))).toEqual([
      ["2026-10-10", "2026-11-10", 30, "10000.00", "300.00"],
      ["2026-11-10", "2026-12-10", 30, "6000.00", "180.00"],
    ]);
  });

  it("takes the capital owed when the case opened for the days before it", () => {
    // Imported with its payments dated on the sheet's cut-off: the debt was 6,000 all along.
    const entries = [entry("2026-01-01", "10000"), entry("2026-11-10", "-4000")];
    expect(figures(run(entries, "2026-10-10", "2026-12-10", "2026-12-01"))).toEqual([
      ["2026-10-10", "2026-12-10", 60, "6000.00", "360.00"],
    ]);
  });

  it("never earns interest on interest, and stops once capital is paid", () => {
    const entries = [
      entry("2026-01-01", "1000"),
      entry("2026-06-01", "500", true),
      entry("2026-07-01", "-1500"),
    ];
    expect(figures(run(entries, "2026-06-01", "2026-12-01", "2026-01-01"))).toEqual([
      ["2026-06-01", "2026-07-01", 30, "1000.00", "30.00"],
    ]);
    expect(run(entries, "2026-12-01", "2026-12-01")).toEqual([]);
  });

  it("rounds the running total, so splitting a stretch keeps its cents", () => {
    const base = usd("33.33");
    const whole = periodInterest([{ from: "2026-01-01", to: "2026-01-31", base }], "3");
    const split = periodInterest(
      Array.from({ length: 29 }, (_, index) => ({
        from: `2026-01-${String(index + 1).padStart(2, "0")}`,
        to: `2026-01-${String(index + 2).padStart(2, "0")}`,
        base,
      })),
      "3",
    );
    expect(totalInterest(whole).toDecimalString()).toBe("0.97");
    expect(totalInterest(split).toDecimalString()).toBe("0.97");
  });

  it("explains itself on the charge", () => {
    const one = run([entry("2024-05-31", "6644.09")], "2026-05-14", "2026-10-31");
    expect(interestReason(one, "3.00")).toBe(
      "3 % mensual del 14/05/2026 al 31/10/2026 (166 días) sobre US$ 6.644,09",
    );
    const two = run(
      [entry("2026-01-01", "10000"), entry("2026-11-10", "-4000")],
      "2026-10-10",
      "2026-12-10",
      "2026-10-15",
    );
    expect(interestReason(two, "2.5")).toBe("2,5 % mensual del 10/10/2026 al 10/12/2026 (60 días)");
  });
});
