import {
  formatCount,
  formatDate,
  formatMoney,
  formatPerMille,
  formatPrice,
  formatQuantity,
} from "@/shared/presentation/format";

/**
 * What a report shows, ready for the screen, Excel and PDF alike (D62): each export draws the same
 * table, so it holds exactly what the filters show. Values are text the way the domain writes them
 * ("1250.00", "2026-11-30"); each column's kind says how to show it and how Excel stores it.
 */
export type ReportColumnKind =
  /** Names and descriptions. */
  | "text"
  /** "2026-11-30". */
  | "date"
  /** Dollars or bolivianos, 2 decimals. */
  | "money"
  /** A note line's unit price: 2 decimals, up to 4 when it has them (D60). */
  | "price"
  /** Units, liters or kilos, up to 3 decimals. */
  | "quantity"
  /** Whole numbers: counts, note numbers. */
  | "integer"
  /** A share as tenths of a percent: 672 is 67.2 %. */
  | "perMille";

export type ReportColumn = {
  key: string;
  label: string;
  kind: ReportColumnKind;
  /** Left out of the PDF, whose sheet only holds about a dozen columns. */
  notInPdf?: boolean;
};

export type ReportValue = string | number | null;

export type ReportRow = Record<string, ReportValue>;

export type ReportSection = {
  /** Shown above its table when a report has several, e.g. one per campaign. */
  title?: string;
  columns: readonly ReportColumn[];
  rows: readonly ReportRow[];
  /** The last row, in bold; its text columns usually say "Total". */
  totals?: ReportRow;
};

export type ReportResult = {
  /** What the figures cover, one line each: "Campaña Invierno 2026", "Técnico: Favio Añez". */
  scope: readonly string[];
  sections: readonly ReportSection[];
};

/** Columns whose values add up and align right. */
export function isNumeric(kind: ReportColumnKind): boolean {
  return kind !== "text" && kind !== "date";
}

/** True when no section has a row. */
export function isEmptyReport(result: ReportResult): boolean {
  return result.sections.every((section) => section.rows.length === 0);
}

/** A value as the screen and the PDF show it: "1.250,00", "30/11/2026", "67,2 %"; empty as "—". */
export function formatReportValue(kind: ReportColumnKind, value: ReportValue): string {
  if (value === null || value === "") return "—";
  switch (kind) {
    case "text":
      return String(value);
    case "date":
      return formatDate(String(value));
    case "money":
      return formatMoney(String(value));
    case "price":
      return formatPrice(String(value));
    case "quantity":
      return formatQuantity(String(value));
    case "integer":
      return formatCount(Number(value));
    case "perMille":
      return formatPerMille(Number(value));
  }
}
