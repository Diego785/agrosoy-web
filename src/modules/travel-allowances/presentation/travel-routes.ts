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

/** The receipt's photo; `?v=` changes with each photo, so the browser never shows an old one (D67). */
export function expenseReceiptPath(expenseId: string, photoId: string): string {
  return `${EXPENSE_REPORTS_PATH}/receipts/${expenseId}?v=${photoId}`;
}

export const VEHICLES_PATH = "/travel/vehicles";
export const NEW_VEHICLE_PATH = "/travel/vehicles/new";

export function editVehiclePath(vehicleId: string): string {
  return `${VEHICLES_PATH}/${vehicleId}`;
}

export const MONTHLY_LIMITS_PATH = "/travel/limits";
