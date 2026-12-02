import "server-only";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { getDb } from "@/shared/infrastructure/db/client";
import { formatDate } from "@/shared/presentation/format";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import { drizzleReportReader } from "../infrastructure/drizzle-report-reader";

export type ReportOption = { id: string; label: string };

/** The choices of a report's filters, newest campaign first. */
export type ReportOptions = { campaigns: ReportOption[]; technicians: ReportOption[] };

export async function loadReportOptions(keys: readonly ReportFilterKey[]): Promise<ReportOptions> {
  const db = getDb();
  const [campaigns, technicians] = await Promise.all([
    keys.includes("campaign") ? drizzleStatementReader(db).campaigns() : [],
    keys.includes("technician") ? drizzleReportReader(db).technicians() : [],
  ]);
  return {
    campaigns: campaigns
      .toSorted((a, b) => b.startsOn.localeCompare(a.startsOn))
      .map((campaign) => ({ id: campaign.id, label: campaignLabel(campaign) })),
    technicians: technicians.map((technician) => ({ id: technician.id, label: technician.name })),
  };
}

/** What the figures cover, one line per filter the report has: "Campaña Invierno 2026". */
export function describeFilter(
  filter: ReportFilter,
  keys: readonly ReportFilterKey[],
  options: ReportOptions,
): string[] {
  const labelOf = (list: ReportOption[], id: string | undefined) =>
    list.find((option) => option.id === id)?.label;
  const lines: string[] = [];
  if (keys.includes("campaign")) {
    const campaign = labelOf(options.campaigns, filter.campaign);
    lines.push(campaign ? `Campaña ${campaign}` : "Todas las campañas");
  }
  if (keys.includes("technician")) {
    const technician = labelOf(options.technicians, filter.technician);
    lines.push(technician ? `Técnico: ${technician}` : "Todos los técnicos");
  }
  if (keys.includes("from") || keys.includes("to")) {
    if (filter.from && filter.to) lines.push(`Del ${formatDate(filter.from)} al ${formatDate(filter.to)}`);
    else if (filter.from) lines.push(`Desde el ${formatDate(filter.from)}`);
    else if (filter.to) lines.push(`Hasta el ${formatDate(filter.to)}`);
  }
  return lines;
}
