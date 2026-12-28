import { Money } from "@/shared/domain/money";

/**
 * A technician's weekly expense report, modeled on Agrosoil's spreadsheet (D30, D68). Amounts are in
 * bolivianos.
 */
export const EXPENSE_REPORT_STATUSES = ["draft", "submitted", "approved", "paid"] as const;
export type ExpenseReportStatus = (typeof EXPENSE_REPORT_STATUSES)[number];

export const EXPENSE_CATEGORIES = [
  "fuel",
  "lodging",
  "food",
  "tolls",
  "entertainment",
  "vehicle_repairs",
  "vehicle_accessories",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** The categories that belong to a vehicle, also when Agrosoil pays them outside any report. */
export const VEHICLE_COST_CATEGORIES = [
  "vehicle_repairs",
  "vehicle_accessories",
] as const satisfies readonly ExpenseCategory[];
export type VehicleCostCategory = (typeof VEHICLE_COST_CATEGORIES)[number];

/** Who paid an expense: the technician from the allowance, or Agrosoil directly. */
export const PAYERS = ["technician", "company"] as const;
export type Payer = (typeof PAYERS)[number];

/** Bs 4,800 a month unless administration sets another limit for the technician. */
export const DEFAULT_MONTHLY_LIMIT = "4800.00";

/**
 * A receipt's photo is of its front and, when the invoice carries detail on the back, of its back too
 * (D68, amended on 18 December 2026).
 */
export const RECEIPT_SIDES = ["front", "back"] as const;
export type ReceiptSide = (typeof RECEIPT_SIDES)[number];

/** Vehicle costs belong to a vehicle and may be paid by Agrosoil; everything else is the technician's. */
export function isVehicleCost(category: ExpenseCategory): category is VehicleCostCategory {
  return category === "vehicle_repairs" || category === "vehicle_accessories";
}

/** Entertainment says what it was for, and "other" what it was (D30). */
export function needsDescription(category: ExpenseCategory): boolean {
  return category === "entertainment" || category === "other";
}

/**
 * The week's first and last fuel loads give the kilometres driven, so a report isn't sent while
 * either lacks the odometer; the loads between them may (administration, 16 December). Expenses come
 * in the order the report lists them, by date.
 */
export function fuelLoadsMissingOdometer<T extends { category: ExpenseCategory; odometer: number | null }>(
  expenses: readonly T[],
): T[] {
  const fuel = expenses.filter((expense) => expense.category === "fuel");
  const ends = fuel.length > 1 ? [fuel[0]!, fuel[fuel.length - 1]!] : fuel;
  return ends.filter((expense) => expense.odometer === null);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function shift(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of a date's week. */
export function weekStartOf(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return shift(isoDate, -((day + 6) % 7));
}

export function isMonday(isoDate: string): boolean {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay() === 1;
}

/**
 * The report's week as the form prints it, Monday to Saturday, and its last day for expenses: a
 * Sunday's expense goes on the week that ends that day, so none is left out.
 */
export function weekOf(weekStart: string): { start: string; saturday: string; end: string } {
  return { start: weekStart, saturday: shift(weekStart, 5), end: shift(weekStart, 6) };
}

export function isInWeek(isoDate: string, weekStart: string): boolean {
  return isoDate >= weekStart && isoDate <= weekOf(weekStart).end;
}

/** The first day of each month the week touches: one, or two when it straddles a month's end. */
export function monthsOfWeek(weekStart: string): string[] {
  const first = `${weekStart.slice(0, 7)}-01`;
  const last = `${weekOf(weekStart).end.slice(0, 7)}-01`;
  return first === last ? [first] : [first, last];
}

export function monthOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

export type ExpenseAmount = { category: ExpenseCategory; amount: string; paidBy: Payer };

export type ReportTotals = {
  /** What the technician paid: the allowance spent. */
  subtotal: string;
  /** Vehicle costs Agrosoil paid directly; shown, never reimbursed. */
  paidByCompany: string;
  cashAdvance: string;
  /** Subtotal minus the cash advanced: reimbursed when positive, returned when negative. */
  balance: string;
};

const bs = (value: string) => Money.parse(value, "BOB");

export function reportTotals(expenses: readonly ExpenseAmount[], cashAdvance: string): ReportTotals {
  const paid = (payer: Payer) =>
    Money.sum(
      expenses.filter((expense) => expense.paidBy === payer).map((expense) => bs(expense.amount)),
      "BOB",
    );
  const subtotal = paid("technician");
  return {
    subtotal: subtotal.toDecimalString(),
    paidByCompany: paid("company").toDecimalString(),
    cashAdvance: bs(cashAdvance).toDecimalString(),
    balance: subtotal.subtract(bs(cashAdvance)).toDecimalString(),
  };
}

/** What the technician paid in each category, every category listed. */
export function categoryTotals(expenses: readonly ExpenseAmount[]): Record<ExpenseCategory, string> {
  return Object.fromEntries(
    EXPENSE_CATEGORIES.map((category) => [
      category,
      Money.sum(
        expenses
          .filter((expense) => expense.category === category && expense.paidBy === "technician")
          .map((expense) => bs(expense.amount)),
        "BOB",
      ).toDecimalString(),
    ]),
  ) as Record<ExpenseCategory, string>;
}

/** A month's allowance against the technician's limit; `remaining` is negative past the limit. */
export function limitUse(spent: string, limit: string): { spent: string; limit: string; remaining: string } {
  return { spent, limit, remaining: bs(limit).subtract(bs(spent)).toDecimalString() };
}
