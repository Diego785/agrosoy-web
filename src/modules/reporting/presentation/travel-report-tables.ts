import { CATEGORY_SHORT_LABELS } from "@/modules/travel-allowances/presentation/travel-labels";
import { EXPENSE_CATEGORIES } from "@/modules/travel-allowances/domain/expense-report";
import type { ReportFilter } from "../application/report-filter";
import type {
  TravelAllowancesReport,
  TravelFigures,
  VehicleCostsReport,
} from "../application/travel-reports";
import { periodText, totalsRow, withoutChosen } from "./report-columns";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

const figureCells = (figures: TravelFigures): ReportRow => ({
  ...Object.fromEntries(EXPENSE_CATEGORIES.map((category) => [category, figures.categories[category]])),
  allowance: figures.total,
  paidByCompany: figures.paidByCompany,
});

/** Report 14: one row per technician and week or month; the limit only by month. */
export function travelAllowancesSection(report: TravelAllowancesReport, filter: ReportFilter): ReportSection {
  const byMonth = report.period === "month";
  const columns = withoutChosen(
    [
      { key: "technician", label: "Técnico", kind: "text" },
      {
        key: "periodStart",
        label: byMonth ? "Mes" : report.period === "week" ? "Semana" : "Día",
        kind: "text",
      },
      ...EXPENSE_CATEGORIES.map((category): ReportColumn => ({
        key: category,
        label: CATEGORY_SHORT_LABELS[category],
        kind: "money",
      })),
      { key: "allowance", label: "Total viáticos", kind: "money" },
      ...(byMonth
        ? ([
            { key: "limit", label: "Límite", kind: "money" },
            { key: "difference", label: "Diferencia", kind: "money" },
          ] satisfies ReportColumn[])
        : []),
      { key: "paidByCompany", label: "Pagó Agrosoil", kind: "money" },
    ],
    filter,
  );
  return {
    columns,
    rows: report.rows.map((row) => ({
      technician: row.technician.name,
      periodStart: periodText(row.periodStart, report.period),
      ...figureCells(row),
      limit: row.limit,
      difference: row.difference,
    })),
    totals: report.rows.length > 1 ? totalsRow(columns, figureCells(report.totals)) : undefined,
  };
}

/** Report 15: maintenance and accessories per vehicle and month. */
export function vehicleCostsSection(report: VehicleCostsReport): ReportSection {
  const columns: ReportColumn[] = [
    { key: "vehicle", label: "Vehículo", kind: "text" },
    { key: "personInCharge", label: "Encargado", kind: "text" },
    { key: "month", label: "Mes", kind: "text" },
    { key: "repairs", label: "Mantenimiento", kind: "money" },
    { key: "accessories", label: "Accesorios", kind: "money" },
    { key: "total", label: "Total", kind: "money" },
    { key: "byTechnician", label: "Con viáticos", kind: "money" },
    { key: "byCompany", label: "Agrosoil", kind: "money" },
  ];
  // Only the amounts: a row also carries its vehicle and month, which the cells show as text.
  const figures = (row: VehicleCostsReport["totals"]): ReportRow => ({
    repairs: row.repairs,
    accessories: row.accessories,
    total: row.total,
    byTechnician: row.byTechnician,
    byCompany: row.byCompany,
  });
  return {
    columns,
    rows: report.rows.map((row) => ({
      vehicle: row.vehicle.name,
      personInCharge: row.personInCharge,
      month: periodText(row.month, "month"),
      ...figures(row),
    })),
    totals: report.rows.length > 1 ? totalsRow(columns, figures(report.totals)) : undefined,
  };
}
