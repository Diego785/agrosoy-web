import "server-only";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { drizzleSupplierRepository } from "@/modules/inventory/infrastructure/drizzle-purchase-repositories";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { getDb } from "@/shared/infrastructure/db/client";
import { formatDate } from "@/shared/presentation/format";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import { drizzleReportReader } from "../infrastructure/drizzle-report-reader";
import { PERIOD_LABELS } from "./report-columns";

export type ReportOption = { id: string; label: string };

/** The choices of a report's filters, newest campaign first, the rest by name. */
export type ReportOptions = {
  campaigns: ReportOption[];
  technicians: ReportOption[];
  zones: ReportOption[];
  customers: ReportOption[];
  products: ReportOption[];
  warehouses: ReportOption[];
  suppliers: ReportOption[];
};

export async function loadReportOptions(keys: readonly ReportFilterKey[]): Promise<ReportOptions> {
  const db = getDb();
  const reader = drizzleReportReader(db);
  const [campaigns, technicians, zones, customers, products, warehouses, suppliers] = await Promise.all([
    keys.includes("campaign") ? drizzleStatementReader(db).campaigns() : [],
    keys.includes("technician") ? reader.technicians() : [],
    keys.includes("zone") ? reader.zones() : [],
    keys.includes("customer") ? reader.customers() : [],
    keys.includes("product") ? reader.products() : [],
    // Inactive ones too: their history still shows in the reports.
    keys.includes("warehouse") ? drizzleWarehouseRepository(db).list() : [],
    keys.includes("supplier") ? drizzleSupplierRepository(db).list() : [],
  ]);
  const named = (records: readonly { id: string; name: string }[]) =>
    records.map((record) => ({ id: record.id, label: record.name }));
  return {
    campaigns: campaigns
      .toSorted((a, b) => b.startsOn.localeCompare(a.startsOn))
      .map((campaign) => ({ id: campaign.id, label: campaignLabel(campaign) })),
    technicians: named(technicians),
    zones: named(zones),
    customers: customers
      .toSorted((a, b) => a.name.localeCompare(b.name, "es"))
      .map((customer) => ({
        id: customer.id,
        label: `${formatCustomerCode(customer.code)} · ${customer.name}`,
      })),
    products: named(products),
    warehouses: named(warehouses),
    suppliers: named(suppliers),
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
  // A warehouse, supplier, zone, customer or product shows only when chosen: "all of them" would add
  // a line to every report.
  const warehouse = keys.includes("warehouse") ? labelOf(options.warehouses, filter.warehouse) : undefined;
  if (warehouse) lines.push(`Almacén: ${warehouse}`);
  const supplier = keys.includes("supplier") ? labelOf(options.suppliers, filter.supplier) : undefined;
  if (supplier) lines.push(`Proveedor: ${supplier}`);
  const zone = keys.includes("zone") ? labelOf(options.zones, filter.zone) : undefined;
  if (zone) lines.push(`Zona: ${zone}`);
  const customer = keys.includes("customer") ? labelOf(options.customers, filter.customer) : undefined;
  if (customer) lines.push(`Cliente: ${customer}`);
  const product = keys.includes("product") ? labelOf(options.products, filter.product) : undefined;
  if (product) lines.push(`Producto: ${product}`);
  if (keys.includes("period")) lines.push(PERIOD_LABELS[filter.period ?? "month"]);
  if (keys.includes("from") || keys.includes("to")) {
    if (filter.from && filter.to) lines.push(`Del ${formatDate(filter.from)} al ${formatDate(filter.to)}`);
    else if (filter.from) lines.push(`Desde el ${formatDate(filter.from)}`);
    else if (filter.to) lines.push(`Hasta el ${formatDate(filter.to)}`);
  }
  return lines;
}
