import { Money } from "@/shared/domain/money";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import type { StatementTotalsView } from "@/modules/receivables/application/statement-view";
import type { ReportFilter } from "../application/report-filter";
import type {
  ComparisonFigures,
  CustomerStatus,
  CustomerStatusGroup,
  Receivables,
  ZonesAndTechnicians,
} from "../application/receivables-reports";
import { NO_TECHNICIAN, NO_ZONE, totalsRow, withoutChosen } from "./report-columns";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

const CUSTOMER_COLUMNS: ReportColumn[] = [
  { key: "code", label: "Código", kind: "text" },
  { key: "customer", label: "Cliente", kind: "text" },
  { key: "zone", label: "Zona", kind: "text" },
  { key: "technician", label: "Técnico", kind: "text" },
];

/** Report 2: a row per customer, campaign and technician with what is still owed. */
export function receivablesSection(report: Receivables, filter: ReportFilter): ReportSection {
  const columns = withoutChosen(
    [
      ...CUSTOMER_COLUMNS,
      { key: "campaign", label: "Campaña", kind: "text" },
      { key: "balance", label: "Saldo", kind: "money" },
      { key: "upTo30", label: "Hasta 30 días", kind: "money" },
      { key: "upTo60", label: "31 a 60 días", kind: "money" },
      { key: "upTo90", label: "61 a 90 días", kind: "money" },
      { key: "over90", label: "Más de 90 días", kind: "money" },
      { key: "overdue", label: "Vencida", kind: "money" },
    ],
    filter,
  );
  const figures = (row: Pick<Receivables["totals"], "balance" | "aging" | "overdue">): ReportRow => ({
    balance: row.balance,
    ...row.aging,
    overdue: row.overdue,
  });
  return {
    columns,
    rows: report.rows.map((row) => ({
      code: formatCustomerCode(row.customerCode),
      customer: row.customerName,
      zone: row.zoneName ?? NO_ZONE,
      technician: row.technicianName ?? NO_TECHNICIAN,
      campaign: campaignLabel(row.campaign),
      ...figures(row),
    })),
    totals: report.rows.length > 1 ? totalsRow(columns, figures(report.totals)) : undefined,
  };
}

/** Report 3: who owes, then who is paid up; a group without customers is left out. */
export function customerStatusSections(report: CustomerStatus, filter: ReportFilter): ReportSection[] {
  return [
    statusSection("Con deuda", report.owing, filter, true),
    statusSection("Cancelados", report.settled, filter, false),
  ].filter((section) => section.rows.length > 0);
}

function statusSection(
  title: string,
  group: CustomerStatusGroup,
  filter: ReportFilter,
  owing: boolean,
): ReportSection {
  const hasOther = [...group.rows.map((row) => row.totals), group.totals].some(
    (totals) => !Money.parse(totals.other).isZero(),
  );
  // Technician is who looks after the customer today; with one chosen, the figures are that
  // technician's sales, so the column goes rather than show someone else.
  const columns = withoutChosen(
    [
      ...CUSTOMER_COLUMNS,
      { key: "delivered", label: "Entregas", kind: "money" },
      { key: "paid", label: "Pagos", kind: "money" },
      { key: "returned", label: "Devoluciones", kind: "money" },
      ...(hasOther ? [{ key: "other", label: "Otros", kind: "money" as const }] : []),
      { key: "balance", label: "Saldo", kind: "money" },
      ...(owing ? [{ key: "overdue", label: "Vencida", kind: "money" as const }] : []),
    ],
    filter,
  );
  const figures = (totals: StatementTotalsView, overdue: string): ReportRow => ({
    delivered: totals.delivered,
    paid: totals.paid,
    returned: totals.returned,
    other: totals.other,
    balance: totals.balance,
    overdue,
  });
  return {
    title: `${title} (${group.rows.length})`,
    columns,
    rows: group.rows.map((row) => ({
      code: formatCustomerCode(row.customerCode),
      customer: row.customerName,
      zone: row.zoneName ?? NO_ZONE,
      technician: row.technicianName ?? NO_TECHNICIAN,
      ...figures(row.totals, row.overdue),
    })),
    totals: group.rows.length > 1 ? totalsRow(columns, figures(group.totals, group.overdue)) : undefined,
  };
}

const COMPARISON_FIGURES: ReportColumn[] = [
  { key: "customers", label: "Clientes", kind: "integer" },
  { key: "netSales", label: "Ventas netas", kind: "money" },
  { key: "collected", label: "Cobrado", kind: "money" },
  { key: "collectedPerMille", label: "% cobrado", kind: "perMille" },
  { key: "debt", label: "Deuda", kind: "money" },
  { key: "inFavor", label: "A favor", kind: "money" },
  { key: "overdue", label: "Vencida", kind: "money" },
];

/** Report 6: the same figures by zone and by technician, each with the whole as its total. */
export function zonesAndTechniciansSections(report: ZonesAndTechnicians): ReportSection[] {
  const section = (
    title: string,
    name: ReportColumn,
    rows: ZonesAndTechnicians["zones"],
    none: string,
  ): ReportSection => {
    const columns = [name, ...COMPARISON_FIGURES];
    return {
      title,
      columns,
      rows: rows.map((row) => ({ [name.key]: row.name ?? none, ...comparisonCells(row) })),
      totals: rows.length > 1 ? totalsRow(columns, comparisonCells(report.totals)) : undefined,
    };
  };
  return [
    section("Por zona", { key: "zone", label: "Zona", kind: "text" }, report.zones, NO_ZONE),
    section(
      "Por técnico",
      { key: "technician", label: "Técnico", kind: "text" },
      report.technicians,
      NO_TECHNICIAN,
    ),
  ].filter((section) => section.rows.length > 0);
}

function comparisonCells(figures: ComparisonFigures): ReportRow {
  return {
    customers: figures.customers,
    netSales: figures.netSales,
    collected: figures.collected,
    collectedPerMille: figures.collectedPerMille,
    debt: figures.debt,
    inFavor: figures.inFavor,
    overdue: figures.overdue,
  };
}
