import type { ReceiptSide } from "../domain/expense-report";

export const EXPENSE_REPORTS_PATH = "/travel";
export const NEW_EXPENSE_REPORT_PATH = "/travel/new";

export function expenseReportPath(reportId: string): string {
  return `${EXPENSE_REPORTS_PATH}/${reportId}`;
}

export function expenseReportPdfPath(reportId: string): string {
  return `${EXPENSE_REPORTS_PATH}/${reportId}/pdf`;
}

export function expensePath(reportId: string, expenseId: string): string {
  return `${EXPENSE_REPORTS_PATH}/${reportId}/expenses/${expenseId}`;
}

/**
 * The receipt's photo, front or back; `?v=` changes with each photo, so the browser never shows an
 * old one (D67).
 */
export function expenseReceiptPath(expenseId: string, photoId: string, side: ReceiptSide = "front"): string {
  return `${EXPENSE_REPORTS_PATH}/receipts/${expenseId}?v=${photoId}${side === "back" ? "&side=back" : ""}`;
}

export const VEHICLES_PATH = "/travel/vehicles";
export const NEW_VEHICLE_PATH = "/travel/vehicles/new";

export function editVehiclePath(vehicleId: string): string {
  return `${VEHICLES_PATH}/${vehicleId}`;
}

export const VEHICLE_COSTS_PATH = "/travel/vehicle-costs";
export const NEW_VEHICLE_COST_PATH = "/travel/vehicle-costs/new";

export function vehicleCostPath(costId: string): string {
  return `${VEHICLE_COSTS_PATH}/${costId}`;
}

/** The invoice's photo, front or back; `?v=` changes with each photo, as for an expense's (D67). */
export function vehicleCostReceiptPath(costId: string, photoId: string, side: ReceiptSide = "front"): string {
  return `${VEHICLE_COSTS_PATH}/receipts/${costId}?v=${photoId}${side === "back" ? "&side=back" : ""}`;
}

export const MONTHLY_LIMITS_PATH = "/travel/limits";
