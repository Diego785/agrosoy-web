import "server-only";
import ExcelJS from "exceljs";
import { formatDateTime } from "@/shared/presentation/format";
import {
  isNumeric,
  type ReportColumn,
  type ReportColumnKind,
  type ReportResult,
  type ReportValue,
} from "./report-table";

const NUMBER_FORMATS: Record<ReportColumnKind, string | undefined> = {
  text: undefined,
  date: "dd/mm/yyyy",
  money: "#,##0.00",
  price: "#,##0.00##",
  quantity: "#,##0.###",
  integer: "#,##0",
  perMille: "0.0%",
};

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F3EC" } };

/**
 * A report as a plain Excel table (D62): one sheet with the report's name, what it covers and when
 * it was made, then each section's table. Numbers and dates are stored as such, so Agrosoil can
 * keep adding and filtering them in Excel.
 */
export async function reportWorkbook(title: string, result: ReportResult): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Agrosoil";
  const sheet = workbook.addWorksheet(sheetName(title));

  sheet.addRow([title]).font = { bold: true, size: 14 };
  for (const line of result.scope) sheet.addRow([line]);
  sheet.addRow([`Generado el ${formatDateTime(new Date())}`]).font = { color: { argb: "FF666666" } };

  const widths: number[] = [];
  for (const section of result.sections) {
    sheet.addRow([]);
    if (section.title) sheet.addRow([section.title]).font = { bold: true, size: 12 };
    const header = sheet.addRow(section.columns.map((column) => column.label));
    header.font = { bold: true };
    header.eachCell((cell) => (cell.fill = HEADER_FILL));
    const body = section.totals ? [...section.rows, section.totals] : section.rows;
    body.forEach((values, index) => {
      const row = sheet.addRow(
        section.columns.map((column) => cellValue(column.kind, values[column.key] ?? null)),
      );
      section.columns.forEach((column, position) => {
        const cell = row.getCell(position + 1);
        const format = NUMBER_FORMATS[column.kind];
        if (format) cell.numFmt = format;
        if (isNumeric(column.kind)) cell.alignment = { horizontal: "right" };
      });
      if (section.totals && index === body.length - 1) row.font = { bold: true };
    });
    section.columns.forEach((column, position) => {
      widths[position] = Math.max(widths[position] ?? 10, columnWidth(column, body));
    });
  }
  widths.forEach((width, position) => (sheet.getColumn(position + 1).width = width));

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/**
 * Excel keeps numbers as binary floating point, so amounts become numbers only here, at the edge,
 * for Excel to add them up; every figure was worked out exactly before (D5).
 */
function cellValue(kind: ReportColumnKind, value: ReportValue): ExcelJS.CellValue {
  if (value === null || value === "") return null;
  switch (kind) {
    case "text":
      return String(value);
    case "date": {
      const [year, month, day] = String(value).split("-").map(Number);
      return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
    }
    case "perMille":
      return Number(value) / 1000;
    default:
      return Number(value);
  }
}

function columnWidth(column: ReportColumn, rows: readonly Record<string, ReportValue>[]): number {
  const longest = Math.max(
    column.label.length,
    ...rows.map((row) => String(row[column.key] ?? "").length + (isNumeric(column.kind) ? 3 : 0)),
  );
  return Math.min(Math.max(longest + 2, 10), 50);
}

/** Excel's sheet names: at most 31 characters, none of : \ / ? * [ ]. */
function sheetName(title: string): string {
  return title.replace(/[:\\/?*[\]]/g, " ").slice(0, 31);
}
