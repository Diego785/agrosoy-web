import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { contentLabel, LINE_LABELS, quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { METHOD_LABELS } from "@/modules/collections/presentation/collection-labels";
import { PAYMENT_METHODS } from "@/modules/collections/domain/payment";
import { formatDate, formatMonth } from "@/shared/presentation/format";
import type { Period } from "../domain/period";
import type { Income, IncomeFigures } from "../application/income-report";
import type { ReportFilter } from "../application/report-filter";
import type {
  BonusesAndSamples,
  ListedLine,
  MovedLine,
  ProductSales,
  ReturnsAndTransfers,
} from "../application/sales-line-reports";
import { NO_TECHNICIAN, noteNumberText, presentationText, totalsRow, withoutChosen } from "./report-columns";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

/** "30/11/2026", "Semana del 30/11/2026" or "Noviembre 2026". */
function periodText(start: string, period: Period): string {
  if (period === "day") return formatDate(start);
  if (period === "week") return `Semana del ${formatDate(start)}`;
  const month = formatMonth(start);
  return month.charAt(0).toUpperCase() + month.slice(1);
}

/** Report 4: a row per period, the methods side by side, dollars and bolivianos. */
export function incomeSection(report: Income): ReportSection {
  const columns: ReportColumn[] = [
    { key: "period", label: "Período", kind: "text" },
    { key: "payments", label: "Cobros", kind: "integer" },
    ...PAYMENT_METHODS.map((method) => ({
      key: method,
      label: METHOD_LABELS[method],
      kind: "money" as const,
    })),
    { key: "total", label: "Total US$", kind: "money" },
    { key: "bolivianos", label: "Recibido en Bs", kind: "money" },
  ];
  const figures = (row: IncomeFigures): ReportRow => ({
    payments: row.payments,
    ...row.byMethod,
    total: row.total,
    bolivianos: row.bolivianos,
  });
  return {
    columns,
    rows: report.rows.map((row) => ({ period: periodText(row.periodStart, report.period), ...figures(row) })),
    totals: report.rows.length > 1 ? totalsRow(columns, figures(report.totals)) : undefined,
  };
}

/** Report 5: a row per presentation, liters and kilos in their own columns so each adds up. */
export function productSalesSection(report: ProductSales): ReportSection {
  const columns: ReportColumn[] = [
    { key: "line", label: "Línea", kind: "text" },
    { key: "code", label: "Código", kind: "text" },
    { key: "product", label: "Producto", kind: "text" },
    { key: "content", label: "Contenido", kind: "text" },
    { key: "quantity", label: "Cantidad", kind: "quantity" },
    { key: "unit", label: "Unidad", kind: "text" },
    { key: "liters", label: "Litros", kind: "quantity" },
    { key: "kilos", label: "Kilos", kind: "quantity" },
    { key: "amount", label: "US$", kind: "money" },
  ];
  return {
    columns,
    rows: report.rows.map((row) => ({
      line: LINE_LABELS[row.line],
      code: row.presentationCode,
      product: row.productName,
      content: contentLabel(row),
      quantity: row.quantity,
      unit: quantityUnitLabel(row),
      liters: row.liters,
      kilos: row.kilos,
      amount: row.amount,
    })),
    totals: report.rows.length > 1 ? totalsRow(columns, report.totals) : undefined,
  };
}

const LINE_COLUMNS: ReportColumn[] = [
  { key: "date", label: "Fecha", kind: "date" },
  { key: "number", label: "Boleta", kind: "text" },
  { key: "customer", label: "Cliente", kind: "text" },
  { key: "technician", label: "Técnico", kind: "text" },
  // Not "product": that is a filter, and a product has several presentations.
  { key: "presentation", label: "Producto", kind: "text" },
  { key: "quantity", label: "Cantidad", kind: "quantity" },
  { key: "unit", label: "Unidad", kind: "text" },
];

function lineCells(line: ListedLine): ReportRow {
  return {
    date: line.noteDate,
    number: noteNumberText(line),
    customer: line.customerName,
    technician: line.technicianName ?? NO_TECHNICIAN,
    presentation: presentationText(line),
    quantity: line.quantity,
    unit: quantityUnitLabel(line),
  };
}

/** Report 7: returns, then campaign transfers with the campaign each leaves and reaches. */
export function returnsAndTransfersSections(
  report: ReturnsAndTransfers,
  filter: ReportFilter,
): ReportSection[] {
  const section = (title: string, rows: MovedLine[], total: string, campaigns: ReportColumn[]) => {
    const columns = withoutChosen(
      [...LINE_COLUMNS, ...campaigns, { key: "amount", label: "US$", kind: "money" }],
      filter,
    );
    return {
      title,
      columns,
      rows: rows.map((row) => ({
        ...lineCells(row),
        fromCampaign: row.from ? campaignLabel(row.from) : null,
        toCampaign: row.to ? campaignLabel(row.to) : null,
        amount: row.amount,
      })),
      totals: rows.length > 1 ? totalsRow(columns, { amount: total }) : undefined,
    };
  };
  return [
    section("Devoluciones", report.returns.rows, report.returns.total, [
      { key: "fromCampaign", label: "Campaña", kind: "text" },
    ]),
    section("Traspasos de campaña", report.transfers.rows, report.transfers.total, [
      { key: "fromCampaign", label: "De", kind: "text" },
      { key: "toCampaign", label: "A", kind: "text" },
    ]),
  ].filter((section) => section.rows.length > 0);
}

const FREE_LABELS = { bonus: "Bonificación", sample: "Muestra" } as const;

/** Report 8: each free line, its reason and what it would have cost. */
export function bonusesAndSamplesSection(report: BonusesAndSamples, filter: ReportFilter): ReportSection {
  const columns = withoutChosen(
    [
      ...LINE_COLUMNS,
      { key: "reason", label: "Motivo", kind: "text" },
      { key: "unitPrice", label: "Precio unitario", kind: "price" },
      { key: "commercialValue", label: "Valor comercial", kind: "money" },
    ],
    filter,
  );
  return {
    columns,
    rows: report.rows.map((row) => ({
      ...lineCells(row),
      reason: FREE_LABELS[row.reason],
      unitPrice: row.unitPrice,
      commercialValue: row.commercialValue,
    })),
    totals: report.rows.length > 1 ? totalsRow(columns, report.totals) : undefined,
  };
}
