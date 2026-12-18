"use server";

import { revalidatePath } from "next/cache";
import { photoFromForm } from "@/modules/files/presentation/photo-response";
import { requireActor } from "@/modules/identity/presentation/current-user";
import type { Actor } from "@/shared/application/actor";
import { withTransaction, type DbExecutor } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import { attachExpenseReceipt, removeExpenseReceipt } from "../application/expense-receipt";
import {
  addExpense,
  approveExpenseReport,
  deleteExpenseReport,
  payExpenseReport,
  removeExpense,
  returnExpenseReport,
  startExpenseReport,
  submitExpenseReport,
  updateExpense,
  updateExpenseReport,
} from "../application/expense-report-use-cases";
import { setMonthlyLimit } from "../application/monthly-limits";
import type {
  ExpenseInput,
  ExpenseReportHeaderInput,
  MonthlyLimitInput,
  ReturnReasonInput,
  StartExpenseReportInput,
  VehicleCostInput,
  VehicleInput,
} from "../application/travel-schemas";
import {
  attachVehicleCostReceipt,
  recordVehicleCost,
  removeVehicleCost,
  removeVehicleCostReceipt,
  updateVehicleCost,
} from "../application/vehicle-cost-use-cases";
import { createVehicle, setVehicleActive, updateVehicle } from "../application/vehicle-use-cases";
import type { ReceiptSide } from "../domain/expense-report";
import {
  expenseReceiptDeps,
  expenseReportDeps,
  monthlyLimitDeps,
  vehicleCostDeps,
  vehicleDeps,
} from "./travel-deps";
import {
  EXPENSE_REPORTS_PATH,
  MONTHLY_LIMITS_PATH,
  VEHICLE_COSTS_PATH,
  VEHICLES_PATH,
  expenseReportPath,
} from "./travel-routes";

// The list shows each report's state and total, so it changes with any of them.
function refresh(reportId?: string) {
  revalidatePath(EXPENSE_REPORTS_PATH);
  if (reportId) revalidatePath(expenseReportPath(reportId), "layout");
}

async function reportAction(
  reportId: string,
  run: (tx: DbExecutor, actor: Actor) => Promise<void>,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => run(tx, actor));
    refresh(reportId);
    return null;
  });
}

export async function startExpenseReportAction(
  input: StartExpenseReportInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => startExpenseReport(expenseReportDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function updateExpenseReportAction(
  reportId: string,
  input: ExpenseReportHeaderInput,
): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) =>
    updateExpenseReport(expenseReportDeps(tx), actor, reportId, input),
  );
}

export async function deleteExpenseReportAction(reportId: string): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => deleteExpenseReport(expenseReportDeps(tx), actor, reportId));
}

export async function addExpenseAction(
  reportId: string,
  input: ExpenseInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => addExpense(expenseReportDeps(tx), actor, reportId, input));
    refresh(reportId);
    return created;
  });
}

export async function updateExpenseAction(
  reportId: string,
  expenseId: string,
  input: ExpenseInput,
): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => updateExpense(expenseReportDeps(tx), actor, expenseId, input));
}

export async function removeExpenseAction(reportId: string, expenseId: string): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => removeExpense(expenseReportDeps(tx), actor, expenseId));
}

export async function attachExpenseReceiptAction(
  reportId: string,
  expenseId: string,
  side: ReceiptSide,
  data: FormData,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    const photo = await photoFromForm(data);
    await withTransaction((tx) =>
      attachExpenseReceipt(expenseReceiptDeps(tx), actor, expenseId, photo, side),
    );
    refresh(reportId);
    return null;
  });
}

export async function removeExpenseReceiptAction(
  reportId: string,
  expenseId: string,
  side: ReceiptSide,
): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) =>
    removeExpenseReceipt(expenseReceiptDeps(tx), actor, expenseId, side),
  );
}

export async function submitExpenseReportAction(reportId: string): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => submitExpenseReport(expenseReportDeps(tx), actor, reportId));
}

export async function approveExpenseReportAction(reportId: string): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => approveExpenseReport(expenseReportDeps(tx), actor, reportId));
}

export async function returnExpenseReportAction(
  reportId: string,
  input: ReturnReasonInput,
): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) =>
    returnExpenseReport(expenseReportDeps(tx), actor, reportId, input),
  );
}

export async function payExpenseReportAction(reportId: string): Promise<ActionResult<null>> {
  return reportAction(reportId, (tx, actor) => payExpenseReport(expenseReportDeps(tx), actor, reportId));
}

// Every expense form offers the vehicles, so they change with any of them.
const refreshVehicles = () => revalidatePath("/travel", "layout");

export async function createVehicleAction(input: VehicleInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => createVehicle(vehicleDeps(tx), actor, input));
    refreshVehicles();
    return created;
  });
}

export async function updateVehicleAction(
  vehicleId: string,
  input: VehicleInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateVehicle(vehicleDeps(tx), actor, vehicleId, input));
    refreshVehicles();
    return null;
  });
}

export async function setVehicleActiveAction(
  vehicleId: string,
  active: boolean,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setVehicleActive(vehicleDeps(tx), actor, vehicleId, active));
    revalidatePath(VEHICLES_PATH, "layout");
    return null;
  });
}

// The list shows every cost with its photo; a cost's page is under it.
const refreshVehicleCosts = () => revalidatePath(VEHICLE_COSTS_PATH, "layout");

async function vehicleCostAction(
  run: (tx: DbExecutor, actor: Actor) => Promise<void>,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => run(tx, actor));
    refreshVehicleCosts();
    return null;
  });
}

export async function recordVehicleCostAction(
  input: VehicleCostInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => recordVehicleCost(vehicleCostDeps(tx), actor, input));
    refreshVehicleCosts();
    return created;
  });
}

export async function updateVehicleCostAction(
  costId: string,
  input: VehicleCostInput,
): Promise<ActionResult<null>> {
  return vehicleCostAction((tx, actor) => updateVehicleCost(vehicleCostDeps(tx), actor, costId, input));
}

export async function removeVehicleCostAction(costId: string): Promise<ActionResult<null>> {
  return vehicleCostAction((tx, actor) => removeVehicleCost(vehicleCostDeps(tx), actor, costId));
}

export async function attachVehicleCostReceiptAction(
  costId: string,
  side: ReceiptSide,
  data: FormData,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    const photo = await photoFromForm(data);
    await withTransaction((tx) => attachVehicleCostReceipt(vehicleCostDeps(tx), actor, costId, photo, side));
    refreshVehicleCosts();
    return null;
  });
}

export async function removeVehicleCostReceiptAction(
  costId: string,
  side: ReceiptSide,
): Promise<ActionResult<null>> {
  return vehicleCostAction((tx, actor) => removeVehicleCostReceipt(vehicleCostDeps(tx), actor, costId, side));
}

export async function setMonthlyLimitAction(
  technicianId: string,
  input: MonthlyLimitInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setMonthlyLimit(monthlyLimitDeps(tx), actor, technicianId, input));
    revalidatePath(MONTHLY_LIMITS_PATH);
    return null;
  });
}
