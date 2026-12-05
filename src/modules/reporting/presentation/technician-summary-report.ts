import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import type { TechnicianSummary, TechnicianSummaryFigures } from "../application/technician-summary";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

const FIGURES: ReportColumn[] = [
  { key: "netSales", label: "Ventas netas", kind: "money" },
  { key: "withoutAgrochemicals", label: "Sin agroquímicos", kind: "money" },
  { key: "cash", label: "Contado", kind: "money" },
  { key: "credit", label: "Crédito", kind: "money" },
  { key: "collected", label: "Cobrado", kind: "money" },
  { key: "collectedPerMille", label: "% cobrado", kind: "perMille" },
  { key: "debt", label: "Deuda total", kind: "money" },
];

const figureCells = (figures: TechnicianSummaryFigures): ReportRow =>
  Object.fromEntries(
    FIGURES.map((column) => [column.key, figures[column.key as keyof TechnicianSummaryFigures]]),
  );

/** Report 1 as a table: a row per technician and campaign, the campaign left out when one is chosen. */
export function technicianSummarySection(summary: TechnicianSummary, oneCampaign: boolean): ReportSection {
  const columns: ReportColumn[] = [
    ...(oneCampaign ? [] : [{ key: "campaign", label: "Campaña", kind: "text" as const }]),
    { key: "technician", label: "Técnico", kind: "text" },
    ...FIGURES,
  ];
  return {
    columns,
    rows: summary.rows.map((row) => ({
      campaign: campaignLabel(row.campaign),
      technician: row.technicianName ?? "Sin técnico",
      ...figureCells(row),
    })),
    totals:
      summary.rows.length > 1
        ? { [oneCampaign ? "technician" : "campaign"]: "Total", ...figureCells(summary.totals) }
        : undefined,
  };
}
