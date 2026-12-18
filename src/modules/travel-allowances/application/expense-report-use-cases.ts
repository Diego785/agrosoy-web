import { z } from "zod";
import type { FileStore } from "@/modules/files/application/file-ports";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { optionalText } from "@/shared/domain/text";
import {
  categoryTotals,
  fuelLoadsMissingOdometer,
  isInWeek,
  isVehicleCost,
  limitUse,
  monthOf,
  monthsOfWeek,
  needsDescription,
  reportTotals,
  weekOf,
  weekStartOf,
  type ExpenseCategory,
  type ExpenseReportStatus,
  type ReportTotals,
} from "../domain/expense-report";
import {
  canEditReport,
  editableReport,
  isOwnDraft,
  managesTravel,
  ownDraft,
  reportLabel,
  visibleReport,
} from "./report-access";
import {
  expenseReportFilterSchema,
  expenseReportHeaderSchema,
  expenseSchema,
  returnReasonSchema,
  startExpenseReportSchema,
} from "./travel-schemas";
import type {
  ExpenseRecord,
  ExpenseReport,
  ExpenseReportListItem,
  ExpenseReportRepository,
  MonthlyLimitStore,
  StatusChange,
  TravelExpense,
  TravelLookups,
  VehicleRepository,
} from "./travel-ports";

export type ExpenseReportDeps = {
  reports: ExpenseReportRepository;
  vehicles: Pick<VehicleRepository, "findById">;
  lookups: Pick<TravelLookups, "profile">;
  limits: Pick<MonthlyLimitStore, "limitOf">;
  files: Pick<FileStore, "remove">;
  audit: AuditTrail;
  /** Today in Bolivia. */
  today: () => string;
};

const shortDate = (isoDate: string) => isoDate.split("-").reverse().slice(0, 2).join("/");

/**
 * The reports a list shows, newest week first: a technician's own, or everyone's for whoever manages
 * travel allowances, who may narrow them to one technician.
 */
export async function listExpenseReports(
  deps: Pick<ExpenseReportDeps, "reports">,
  actor: Actor,
  input: unknown,
): Promise<ExpenseReportListItem[]> {
  if (!managesTravel(actor)) assertCan(actor, "travel.report");
  const filter = validateInput(expenseReportFilterSchema, input ?? {});
  return deps.reports.list({
    technicianId: managesTravel(actor) ? filter.technician : actor.id,
    status: filter.status,
  });
}

/** A month the report's week falls in, against the technician's limit. */
export type MonthUse = { month: string; spent: string; limit: string; remaining: string };

export type ExpenseReportView = ExpenseReport & {
  totals: ReportTotals;
  categories: Record<ExpenseCategory, string>;
  months: MonthUse[];
  /** `edit`: change the header and the expenses; `submit`: send or delete the technician's own draft. */
  allowed: { edit: boolean; submit: boolean; approve: boolean; returnIt: boolean; pay: boolean };
};

/**
 * A report with its totals and the month's use of the limit. Sent reports count in their month; a
 * draft also counts on its own page, so the technician sees where they stand before sending it.
 */
export async function getExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "limits">,
  actor: Actor,
  reportId: unknown,
): Promise<ExpenseReportView> {
  const report = await visibleReport(deps.reports, actor, reportId);
  const limit = await deps.limits.limitOf(report.technician.id);
  const months = await Promise.all(
    monthsOfWeek(report.weekStart).map(async (month): Promise<MonthUse> => {
      const sent = Money.parse(await deps.reports.spentInMonth(report.technician.id, month), "BOB");
      const own =
        report.status === "draft"
          ? Money.parse(
              reportTotals(
                report.expenses.filter((expense) => monthOf(expense.expenseDate) === month),
                "0",
              ).subtotal,
              "BOB",
            )
          : Money.zero("BOB");
      return { month, ...limitUse(sent.add(own).toDecimalString(), limit) };
    }),
  );
  const manages = managesTravel(actor);
  return {
    ...report,
    totals: reportTotals(report.expenses, report.cashAdvance),
    categories: categoryTotals(report.expenses),
    months,
    allowed: {
      edit: canEditReport(actor, report),
      submit: isOwnDraft(actor, report),
      approve: manages && report.status === "submitted",
      returnIt: manages && (report.status === "submitted" || report.status === "approved"),
      pay: manages && report.status === "approved",
    },
  };
}

/**
 * Starts the technician's report for a week, carrying their position and zone of work as the form
 * prints them. There is one per week, and none for a week that hasn't started.
 */
export async function startExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "lookups" | "audit" | "today">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "travel.report");
  const values = validateInput(startExpenseReportSchema, input);
  const weekStart = weekStartOf(values.weekOf);
  if (weekStart > weekStartOf(deps.today())) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { weekOf: ["Esa semana todavía no empezó."] },
    });
  }
  if (await deps.reports.findIdByWeek(actor.id, weekStart)) {
    throw new DomainError("DUPLICATE", { field: "weekOf" });
  }
  const profile = await deps.lookups.profile(actor.id);
  const created = await deps.reports.insert({
    technicianId: actor.id,
    weekStart,
    ...profile,
    cashAdvance: Money.parse(values.cashAdvance, "BOB").toDecimalString(),
    observations: optionalText(values.observations) ?? null,
  });
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.create_report",
    entityType: "expense_report",
    entityId: created.id,
    payload: { name: reportLabel({ technician: actor, weekStart }), weekStart },
  });
  return created;
}

/**
 * The cash advanced and the observations; the position and zone are read again from the technician,
 * also when administration is the one correcting the report.
 */
export async function updateExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "lookups" | "audit">,
  actor: Actor,
  reportId: unknown,
  input: unknown,
): Promise<void> {
  const report = await editableReport(deps.reports, actor, reportId);
  const values = validateInput(expenseReportHeaderSchema, input);
  const cashAdvance = Money.parse(values.cashAdvance, "BOB").toDecimalString();
  await deps.reports.updateHeader(report.id, {
    ...(await deps.lookups.profile(report.technician.id)),
    cashAdvance,
    observations: optionalText(values.observations) ?? null,
  });
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.update_report",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), cashAdvance, previousCashAdvance: report.cashAdvance },
  });
}

/** A draft can be thrown away, receipts included; a sent report stays. */
export async function deleteExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "files" | "audit">,
  actor: Actor,
  reportId: unknown,
): Promise<void> {
  const report = await ownDraft(deps.reports, actor, reportId);
  for (const expense of report.expenses) {
    if (expense.receiptId) await deps.files.remove("expense_receipt", expense.id);
    if (expense.receiptBackId) await deps.files.remove("expense_receipt_back", expense.id);
  }
  await deps.reports.delete(report.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.delete_report",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), expenses: report.expenses.length },
  });
}

export async function addExpense(
  deps: Pick<ExpenseReportDeps, "reports" | "vehicles" | "audit">,
  actor: Actor,
  reportId: unknown,
  input: unknown,
): Promise<{ id: string }> {
  const report = await editableReport(deps.reports, actor, reportId);
  const record = {
    ...(await validExpense(deps.vehicles, report, input)),
    correctedBy: correctorOf(actor, report),
  };
  const created = await deps.reports.addExpense(report.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.add_expense",
    entityType: "expense_report",
    entityId: report.id,
    payload: {
      name: reportLabel(report),
      expenseId: created.id,
      category: record.category,
      amount: record.amount,
    },
  });
  return created;
}

export async function updateExpense(
  deps: Pick<ExpenseReportDeps, "reports" | "vehicles" | "audit">,
  actor: Actor,
  expenseId: unknown,
  input: unknown,
): Promise<void> {
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  const record = {
    ...(await validExpense(deps.vehicles, report, input, expense)),
    correctedBy: correctorOf(actor, report),
  };
  await deps.reports.updateExpense(expense.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.update_expense",
    entityType: "expense_report",
    entityId: report.id,
    payload: {
      name: reportLabel(report),
      expenseId: expense.id,
      category: record.category,
      amount: record.amount,
      previousAmount: expense.amount,
    },
  });
}

/** Takes an expense off a report, with its receipt. */
export async function removeExpense(
  deps: Pick<ExpenseReportDeps, "reports" | "files" | "audit">,
  actor: Actor,
  expenseId: unknown,
): Promise<void> {
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  if (expense.receiptId) await deps.files.remove("expense_receipt", expense.id);
  if (expense.receiptBackId) await deps.files.remove("expense_receipt_back", expense.id);
  await deps.reports.deleteExpense(expense.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.remove_expense",
    entityType: "expense_report",
    entityId: report.id,
    payload: {
      name: reportLabel(report),
      expenseId: expense.id,
      category: expense.category,
      amount: expense.amount,
    },
  });
}

/** The technician sends the draft to management; it stops being editable (D30). */
export async function submitExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "audit">,
  actor: Actor,
  reportId: unknown,
): Promise<void> {
  const report = await ownDraft(deps.reports, actor, reportId);
  if (report.expenses.length === 0 && Money.parse(report.cashAdvance, "BOB").isZero()) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { root: ["Agrega al menos un gasto antes de enviarlo."] },
    });
  }
  const missing = fuelLoadsMissingOdometer(report.expenses);
  if (missing.length > 0) {
    const dates = missing.map((expense) => expense.expenseDate.split("-").reverse().join("/"));
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: {
        root: [
          missing.length === 1
            ? `Falta el kilometraje en la carga de combustible del ${dates[0]}: la primera y la última carga de la semana lo llevan.`
            : `Falta el kilometraje en la primera y la última carga de combustible (${dates.join(" y ")}).`,
        ],
      },
    });
  }
  await moveReport(
    deps,
    actor,
    report,
    ["draft"],
    { status: "submitted", by: actor.id },
    "travel.submit_report",
  );
}

export async function approveExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "audit">,
  actor: Actor,
  reportId: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const report = await visibleReport(deps.reports, actor, reportId);
  await moveReport(
    deps,
    actor,
    report,
    ["submitted"],
    { status: "approved", by: actor.id },
    "travel.approve_report",
  );
}

/** Sends a report back to its technician as a draft, saying what to correct; a paid one stays. */
export async function returnExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "audit">,
  actor: Actor,
  reportId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const report = await visibleReport(deps.reports, actor, reportId);
  const { reason } = validateInput(returnReasonSchema, input);
  await moveReport(
    deps,
    actor,
    report,
    ["submitted", "approved"],
    { status: "draft", returnReason: reason },
    "travel.return_report",
    { reason },
  );
}

/** Administration paid the technician what the report owes them, or received what they returned. */
export async function payExpenseReport(
  deps: Pick<ExpenseReportDeps, "reports" | "audit">,
  actor: Actor,
  reportId: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const report = await visibleReport(deps.reports, actor, reportId);
  const { balance } = reportTotals(report.expenses, report.cashAdvance);
  await moveReport(deps, actor, report, ["approved"], { status: "paid", by: actor.id }, "travel.pay_report", {
    balance,
  });
}

async function moveReport(
  deps: Pick<ExpenseReportDeps, "reports" | "audit">,
  actor: Actor,
  report: ExpenseReport,
  from: readonly ExpenseReportStatus[],
  change: StatusChange,
  action: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  if (!from.includes(report.status) || !(await deps.reports.changeStatus(report.id, from, change))) {
    throw new DomainError("INVALID_STATE", { status: report.status });
  }
  await deps.audit.record({
    actorId: actor.id,
    action,
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), ...payload },
  });
}

async function editableExpense(
  reports: ExpenseReportRepository,
  actor: Actor,
  expenseId: unknown,
): Promise<{ report: ExpenseReport; expense: TravelExpense }> {
  if (!managesTravel(actor)) assertCan(actor, "travel.report");
  const id = validateInput(z.uuid(), expenseId);
  const found = await reports.findExpense(id);
  if (!found) throw new DomainError("NOT_FOUND", { entity: "travel_expense", id });
  return { report: await editableReport(reports, actor, found.reportId), expense: found.expense };
}

/**
 * An expense as the form describes it, checked against its report: dated in the report's week,
 * vehicle costs with an active vehicle (or the one it already had), and a description where the
 * category needs one. Only vehicle costs can be paid by Agrosoil; only fuel keeps the odometer.
 */
/** Administration correcting someone's report leaves its name on the expense (D68, 17 December). */
function correctorOf(actor: Actor, report: ExpenseReport): string | null {
  return actor.id === report.technician.id ? null : actor.id;
}

async function validExpense(
  vehicles: Pick<VehicleRepository, "findById">,
  report: ExpenseReport,
  input: unknown,
  existing?: TravelExpense,
): Promise<Omit<ExpenseRecord, "correctedBy">> {
  const values = validateInput(expenseSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  if (!isInWeek(values.expenseDate, report.weekStart)) {
    const week = weekOf(report.weekStart);
    fieldErrors.expenseDate = [
      `Tiene que ser de la semana del informe: del ${shortDate(week.start)} al ${shortDate(week.end)}.`,
    ];
  }
  const vehicleCost = isVehicleCost(values.category);
  if (vehicleCost) {
    const vehicle = values.vehicleId ? await vehicles.findById(values.vehicleId) : undefined;
    if (!vehicle) fieldErrors.vehicleId = ["Elige el vehículo."];
    else if (!vehicle.isActive && vehicle.id !== existing?.vehicle?.id) {
      fieldErrors.vehicleId = ["Ese vehículo está desactivado; elige otro."];
    }
  }
  const description = optionalText(values.description);
  if (needsDescription(values.category) && !description) {
    fieldErrors.description = [
      values.category === "entertainment" ? "Escribe para qué fue." : "Escribe qué fue.",
    ];
  }
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  return {
    expenseDate: values.expenseDate,
    category: values.category,
    amount: Money.parse(values.amount, "BOB").toDecimalString(),
    paidBy: vehicleCost ? values.paidBy : "technician",
    vehicleId: vehicleCost ? (values.vehicleId ?? null) : null,
    odometer: values.category === "fuel" && values.odometer ? Number(values.odometer) : null,
    controlCode: optionalText(values.controlCode) ?? null,
    description: description ?? null,
  };
}
