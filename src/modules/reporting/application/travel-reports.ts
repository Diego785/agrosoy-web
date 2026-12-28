import {
  DEFAULT_MONTHLY_LIMIT,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from "@/modules/travel-allowances/domain/expense-report";
import type { Actor } from "@/shared/application/actor";
import { assertCan, can } from "@/shared/application/permissions";
import { Money } from "@/shared/domain/money";
import { periodStart, type Period } from "../domain/period";
import { reportFilterFor } from "./report-filter";
import type { ReportNamed } from "./report-ports";
import type { ReportTravelExpense, TravelReportDeps } from "./travel-report-ports";

export type TravelFigures = {
  /** What the technician paid, per category. */
  categories: Record<ExpenseCategory, string>;
  /** Their sum: the allowance spent. */
  total: string;
  /** Vehicle costs Agrosoil paid directly; never part of the allowance. */
  paidByCompany: string;
};

export type TravelRow = TravelFigures & {
  technician: ReportNamed;
  periodStart: string;
  /** By month only: the technician's limit and what is left of it (negative past it). */
  limit: string | null;
  difference: string | null;
};

export type TravelAllowancesReport = { period: Period; rows: TravelRow[]; totals: TravelFigures };

const bs = (value: string) => Money.parse(value, "BOB");
const sum = (expenses: readonly Pick<ReportTravelExpense, "amount">[]) =>
  Money.sum(
    expenses.map((expense) => bs(expense.amount)),
    "BOB",
  );

function figures(expenses: readonly ReportTravelExpense[]): TravelFigures {
  const own = expenses.filter((expense) => expense.paidBy === "technician");
  const categories = Object.fromEntries(
    EXPENSE_CATEGORIES.map((category) => [
      category,
      sum(own.filter((expense) => expense.category === category)).toDecimalString(),
    ]),
  ) as Record<ExpenseCategory, string>;
  return {
    categories,
    total: sum(own).toDecimalString(),
    paidByCompany: sum(expenses.filter((expense) => expense.paidBy === "company")).toDecimalString(),
  };
}

/**
 * Report 14: what each technician spent per category, by week or month (proposal, M11), from the
 * reports already sent. By month it compares the allowance with the technician's limit; one
 * technician by week is the spreadsheet's monthly summary per category and week (D30).
 */
export async function travelAllowances(
  deps: TravelReportDeps,
  actor: Actor,
  input: unknown,
): Promise<TravelAllowancesReport> {
  const filter = reportFilterFor(actor, input);
  if (!can(actor, "travel.manage")) assertCan(actor, "travel.report");
  const technicianId = can(actor, "travel.manage") ? filter.technician : actor.id;
  const period = filter.period ?? "month";
  const [expenses, limits] = await Promise.all([
    deps.travel.expenses({ technicianId, from: filter.from, to: filter.to }),
    deps.travel.monthlyLimits(),
  ]);
  const limitOf = new Map(limits.map((limit) => [limit.technicianId, limit.amount]));
  const rows = [
    ...Map.groupBy(
      expenses,
      (expense) => `${expense.technician.id}|${periodStart(expense.expenseDate, period)}`,
    ).values(),
  ]
    .map((own): TravelRow => {
      const first = own[0]!;
      const spent = figures(own);
      const limit = period === "month" ? (limitOf.get(first.technician.id) ?? DEFAULT_MONTHLY_LIMIT) : null;
      return {
        technician: first.technician,
        periodStart: periodStart(first.expenseDate, period),
        ...spent,
        limit,
        difference: limit === null ? null : bs(limit).subtract(bs(spent.total)).toDecimalString(),
      };
    })
    .toSorted(
      (a, b) =>
        a.technician.name.localeCompare(b.technician.name, "es") ||
        a.periodStart.localeCompare(b.periodStart),
    );
  return { period, rows, totals: figures(expenses) };
}

export type VehicleCostRow = {
  vehicle: ReportNamed;
  personInCharge: string | null;
  month: string;
  repairs: string;
  accessories: string;
  total: string;
  byTechnician: string;
  byCompany: string;
};

export type VehicleCostsReport = {
  rows: VehicleCostRow[];
  totals: Omit<VehicleCostRow, "vehicle" | "personInCharge" | "month">;
};

/** A vehicle cost from a report or recorded apart, as report 15 adds them up. */
type VehicleCostEntry = Pick<ReportTravelExpense, "expenseDate" | "category" | "amount" | "paidBy"> & {
  vehicle: NonNullable<ReportTravelExpense["vehicle"]>;
};

function vehicleFigures(expenses: readonly VehicleCostEntry[]): VehicleCostsReport["totals"] {
  return {
    repairs: sum(expenses.filter((expense) => expense.category === "vehicle_repairs")).toDecimalString(),
    accessories: sum(
      expenses.filter((expense) => expense.category === "vehicle_accessories"),
    ).toDecimalString(),
    total: sum(expenses).toDecimalString(),
    byTechnician: sum(expenses.filter((expense) => expense.paidBy === "technician")).toDecimalString(),
    byCompany: sum(expenses.filter((expense) => expense.paidBy === "company")).toDecimalString(),
  };
}

/**
 * Report 15: each vehicle's maintenance and accessories per month, whoever paid them (D30): the
 * spreadsheet's monthly cost per vehicle. The ones Agrosoil paid outside any report count as its own.
 */
export async function vehicleCosts(
  deps: TravelReportDeps,
  actor: Actor,
  input: unknown,
): Promise<VehicleCostsReport> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "travel.manage");
  const [reported, direct] = await Promise.all([
    deps.travel.expenses({ from: filter.from, to: filter.to, vehicleCostsOnly: true }),
    deps.travel.vehicleCosts({ from: filter.from, to: filter.to }),
  ]);
  const expenses: VehicleCostEntry[] = [
    ...reported.flatMap(({ vehicle, ...expense }) => (vehicle ? [{ ...expense, vehicle }] : [])),
    ...direct.map((cost) => ({
      expenseDate: cost.costDate,
      category: cost.category,
      amount: cost.amount,
      paidBy: "company" as const,
      vehicle: cost.vehicle,
    })),
  ];
  const rows = [
    ...Map.groupBy(
      expenses,
      (expense) => `${expense.vehicle.id}|${periodStart(expense.expenseDate, "month")}`,
    ).values(),
  ]
    .map((own): VehicleCostRow => {
      const vehicle = own[0]!.vehicle;
      return {
        vehicle: { id: vehicle.id, name: vehicle.name },
        personInCharge: vehicle.personInCharge,
        month: periodStart(own[0]!.expenseDate, "month"),
        ...vehicleFigures(own),
      };
    })
    .toSorted((a, b) => a.vehicle.name.localeCompare(b.vehicle.name, "es") || a.month.localeCompare(b.month));
  return { rows, totals: vehicleFigures(expenses) };
}
