import { presentationLabel } from "@/modules/catalog/presentation/catalog-labels";
import { formatDocumentNumber } from "@/shared/presentation/format";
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

/** The totals row: "Total" under the first column, then the figures that add up. */
export function totalsRow(columns: readonly ReportColumn[], figures: ReportRow): ReportRow {
  return { [columns[0]?.key ?? "total"]: "Total", ...figures };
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

export const NO_TECHNICIAN = "Sin técnico";
export const NO_ZONE = "Sin zona";

export const PERIOD_LABELS: Record<Period, string> = { day: "Por día", week: "Por semana", month: "Por mes" };
