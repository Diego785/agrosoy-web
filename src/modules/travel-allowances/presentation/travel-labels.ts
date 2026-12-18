import type { ExpenseCategory, ExpenseReportStatus, Payer } from "../domain/expense-report";

/** The categories as Agrosoil's spreadsheet names them (glossary). */
export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  fuel: "Combustible",
  lodging: "Hospedaje",
  food: "Alimentación",
  tolls: "Peaje y tasa de rodaje",
  entertainment: "Gastos de representación",
  vehicle_repairs: "Mantenimiento y reparaciones",
  vehicle_accessories: "Accesorios de vehículo",
  other: "Otros",
};

/** Short enough for a report's column. */
export const CATEGORY_SHORT_LABELS: Record<ExpenseCategory, string> = {
  fuel: "Combustible",
  lodging: "Hospedaje",
  food: "Alimentación",
  tolls: "Peaje",
  entertainment: "Representación",
  vehicle_repairs: "Mantenimiento",
  vehicle_accessories: "Accesorios",
  other: "Otros",
};

export const PAYER_LABELS: Record<Payer, string> = {
  technician: "Con viáticos",
  company: "Agrosoil",
};

export const REPORT_STATUS_LOOK: Record<
  ExpenseReportStatus,
  { label: string; variant: "neutral" | "warning" | "info" | "success" }
> = {
  draft: { label: "Borrador", variant: "neutral" },
  submitted: { label: "Por aprobar", variant: "warning" },
  approved: { label: "Por pagar", variant: "info" },
  paid: { label: "Pagado", variant: "success" },
};

/** "Semana del 30/11 al 05/12/2026", Monday to Saturday as the form prints it. */
export function weekLabel(start: string, saturday: string): string {
  const [, startMonth, startDay] = start.split("-");
  const [year, month, day] = saturday.split("-");
  return `Semana del ${startDay}/${startMonth} al ${day}/${month}/${year}`;
}

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** "Lunes" for 2026-12-08: food goes by day of the week, as the paper form lists it. */
export function weekdayName(date: string): string {
  return WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
}
