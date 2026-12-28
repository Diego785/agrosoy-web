import { describe, expect, it } from "vitest";
import {
  categoryTotals,
  fuelLoadsMissingOdometer,
  isInWeek,
  limitUse,
  monthsOfWeek,
  reportTotals,
  weekOf,
  weekStartOf,
} from "./expense-report";

describe("an expense report's week", () => {
  it("starts on the Monday of any of its days and takes expenses until Sunday", () => {
    expect(weekStartOf("2026-12-03")).toBe("2026-11-30");
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30");
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30");
    expect(weekOf("2026-11-30")).toEqual({ start: "2026-11-30", saturday: "2026-12-05", end: "2026-12-06" });
    expect(isInWeek("2026-12-06", "2026-11-30")).toBe(true);
    expect(isInWeek("2026-12-07", "2026-11-30")).toBe(false);
    expect(isInWeek("2026-11-29", "2026-11-30")).toBe(false);
  });

  it("falls in one month, or two at a month's end", () => {
    expect(monthsOfWeek("2026-11-30")).toEqual(["2026-11-01", "2026-12-01"]);
    expect(monthsOfWeek("2026-12-07")).toEqual(["2026-12-01"]);
    expect(monthsOfWeek("2026-12-28")).toEqual(["2026-12-01", "2027-01-01"]);
  });
});

describe("an expense report's totals", () => {
  const expenses = [
    { category: "fuel", amount: "300.00", paidBy: "technician" },
    { category: "fuel", amount: "0.50", paidBy: "technician" },
    { category: "vehicle_repairs", amount: "900.00", paidBy: "company" },
    { category: "vehicle_accessories", amount: "100.00", paidBy: "technician" },
  ] as const;

  it("reimburses what the technician paid beyond the cash advanced, or has them return the rest", () => {
    expect(reportTotals(expenses, "200.00")).toEqual({
      subtotal: "400.50",
      paidByCompany: "900.00",
      cashAdvance: "200.00",
      balance: "200.50",
    });
    expect(reportTotals(expenses, "500").balance).toBe("-99.50");
    expect(reportTotals([], "0").balance).toBe("0.00");
  });

  it("adds up each category with what the technician paid", () => {
    expect(categoryTotals(expenses)).toMatchObject({
      fuel: "300.50",
      vehicle_repairs: "0.00",
      vehicle_accessories: "100.00",
      food: "0.00",
    });
  });

  it("compares the month with the limit", () => {
    expect(limitUse("5000.00", "4800.00")).toEqual({
      spent: "5000.00",
      limit: "4800.00",
      remaining: "-200.00",
    });
  });
});

describe("the odometer on fuel loads (administration, 16 December)", () => {
  const fuel = (id: string, odometer: number | null) => ({ id, category: "fuel" as const, odometer });
  const food = { id: "food", category: "food" as const, odometer: null };

  it("asks for it on the week's first and last load only", () => {
    const loads = [fuel("mon", null), food, fuel("wed", null), fuel("fri", 125400)];
    expect(fuelLoadsMissingOdometer(loads).map((expense) => expense.id)).toEqual(["mon"]);
    expect(fuelLoadsMissingOdometer([fuel("mon", 125000), fuel("wed", null), fuel("fri", 125400)])).toEqual(
      [],
    );
  });

  it("asks for it on a single load, and on nothing in a week without fuel", () => {
    expect(fuelLoadsMissingOdometer([food, fuel("tue", null)]).map((expense) => expense.id)).toEqual(["tue"]);
    expect(fuelLoadsMissingOdometer([food])).toEqual([]);
  });
});
