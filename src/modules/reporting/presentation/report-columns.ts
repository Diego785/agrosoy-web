import { presentationLabel } from "@/modules/catalog/presentation/catalog-labels";
import type { StockPresentation } from "@/modules/inventory/application/inventory-ports";
import { formatDate, formatDocumentNumber, formatMonth } from "@/shared/presentation/format";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import type { Period } from "../domain/period";
import type { LinePresentation, ListedLine } from "../application/sales-line-reports";
import type { ReportColumn, ReportRow } from "./report-table";

/**
 * Leaves out the columns the filter already fixed, whose value would repeat on every row: a column
 * keyed like a filter ("campaign", "technician", "zone", "customer") goes when that filter is set.
 */
export function withoutChosen(columns: readonly ReportColumn[], filter: ReportFilter): ReportColumn[] {
  return columns.filter((column) => filter[column.key as ReportFilterKey] === undefined);
}

/**
 * The totals row: "Total" under the first text column, then the figures that add up. Not under a
 * date, which would show it as one.
 */
export function totalsRow(columns: readonly ReportColumn[], figures: ReportRow): ReportRow {
  const label = columns.find((column) => column.kind === "text") ?? columns[0];
  return { [label?.key ?? "total"]: "Total", ...figures };
}

/** "001250", or the sheet's own number for a note brought in from a spreadsheet. */
export function noteNumberText(line: Pick<ListedLine, "number" | "sheetNumber">): string | null {
  if (line.number !== null) return formatDocumentNumber(line.number);
  return line.sheetNumber !== null ? `${line.sheetNumber} (planilla)` : null;
}

/** "001 · Fulvin 40-22 · 20 L" */
export function presentationText(line: LinePresentation): string {
  return presentationLabel(line.productName, {
    code: line.presentationCode,
    content: line.content,
    unit: line.unit,
  });
}

/** The same for a presentation as stock names it. */
export function stockPresentationText(presentation: StockPresentation): string {
  return presentationLabel(presentation.productName, presentation);
}

export const NO_TECHNICIAN = "Sin técnico";
export const NO_ZONE = "Sin zona";

/** "30/11/2026", "Semana del 30/11/2026" or "Noviembre 2026". */
export function periodText(start: string, period: Period): string {
  if (period === "day") return formatDate(start);
  if (period === "week") return `Semana del ${formatDate(start)}`;
  const month = formatMonth(start);
  return month.charAt(0).toUpperCase() + month.slice(1);
}

export const PERIOD_LABELS: Record<Period, string> = { day: "Por día", week: "Por semana", month: "Por mes" };
