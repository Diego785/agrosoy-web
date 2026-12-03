import "server-only";
import type { Actor } from "@/shared/application/actor";
import { can, type Permission } from "@/shared/application/permissions";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import { income } from "../application/income-report";
import { customerStatus, receivables, zonesAndTechnicians } from "../application/receivables-reports";
import { bonusesAndSamples, returnsAndTransfers, salesByProduct } from "../application/sales-line-reports";
import { technicianSummary } from "../application/technician-summary";
import {
  customerStatusSections,
  receivablesSection,
  zonesAndTechniciansSections,
} from "./receivables-report-tables";
import { reportDeps } from "./report-deps";
import type { ReportSection } from "./report-table";
import {
  bonusesAndSamplesSection,
  incomeSection,
  productSalesSection,
  returnsAndTransfersSections,
} from "./sales-report-tables";
import { technicianSummarySection } from "./technician-summary-report";

export type ReportArea = "sales" | "inventory" | "travel";

export const REPORT_AREAS: Record<ReportArea, string> = {
  sales: "Ventas y cobranzas",
  inventory: "Inventario y compras",
  travel: "Viáticos",
};

export type ReportEntry = {
  slug: string;
  /** Its number in the proposal's list (M11). */
  number: number;
  title: string;
  summary: string;
  area: ReportArea;
  /** The filters it offers, in the order the bar shows them. */
  filters: readonly ReportFilterKey[];
  /** What else it needs besides "reports.view". */
  requires: readonly Permission[];
  /** Printed landscape: wide tables. */
  landscape: boolean;
  /** Lines added under the filters' own: units, how a figure is worked out. */
  notes: readonly string[];
  /** Runs the report's use case, which checks the actor and scopes the filter itself (D3, D62). */
  load: (actor: Actor, input: unknown, filter: ReportFilter) => Promise<ReportSection[]>;
};

/** Only reports that already work are listed; each appears as it is delivered. */
export const REPORTS: readonly ReportEntry[] = [
  {
    slug: "technician-summary",
    number: 1,
    title: "Resumen del técnico",
    summary:
      "Ventas netas, sin agroquímicos, contado y crédito, lo cobrado y la deuda: la base de la comisión.",
    area: "sales",
    filters: ["campaign", "technician"],
    requires: [],
    landscape: true,
    notes: ["Montos en US$", "% cobrado: cobrado sobre ventas netas"],
    load: async (actor, input, filter) => [
      technicianSummarySection(
        await technicianSummary(reportDeps(), actor, input),
        filter.campaign !== undefined,
      ),
    ],
  },
  {
    slug: "receivables",
    number: 2,
    title: "Cuentas por cobrar",
    summary: "Lo que debe cada cliente por campaña y técnico, cuánto tiempo lleva y cuánto está vencido.",
    area: "sales",
    filters: ["campaign", "technician", "zone", "customer"],
    requires: [],
    landscape: true,
    notes: [
      "Montos en US$",
      "Antigüedad desde la fecha de cada entrega o cargo",
      "Vencida: saldo de campañas cuyo vencimiento ya pasó",
    ],
    load: async (actor, input, filter) => [
      receivablesSection(await receivables(reportDeps(), actor, input), filter),
    ],
  },
  {
    slug: "customer-status",
    number: 3,
    title: "Clientes con deuda y cancelados",
    summary: "Quién todavía debe y quién ya pagó todo, con sus entregas, pagos y devoluciones.",
    area: "sales",
    filters: ["campaign", "technician", "zone"],
    requires: [],
    landscape: true,
    notes: ["Montos en US$", "Cancelados: sin saldo o con saldo a favor (en negativo)"],
    load: async (actor, input, filter) =>
      customerStatusSections(await customerStatus(reportDeps(), actor, input), filter),
  },
  {
    slug: "income",
    number: 4,
    title: "Ingresos",
    summary: "Lo cobrado por día, semana o mes, por forma de pago, en dólares y en bolivianos.",
    area: "sales",
    filters: ["period", "campaign", "technician", "zone", "from", "to"],
    requires: [],
    landscape: true,
    notes: ["Montos en US$; en Bs, lo recibido o su equivalente al tipo de cambio de cada pago"],
    load: async (actor, input) => [incomeSection(await income(reportDeps(), actor, input))],
  },
  {
    slug: "sales-by-product",
    number: 5,
    title: "Ventas por producto",
    summary: "Cantidad, litros, kilos y dólares vendidos de cada presentación, descontadas las devoluciones.",
    area: "sales",
    filters: ["campaign", "technician", "zone", "customer", "product", "from", "to"],
    requires: [],
    landscape: true,
    notes: ["Montos en US$", "Descontadas las devoluciones; sin bonificaciones, muestras ni traspasos"],
    load: async (actor, input) => [productSalesSection(await salesByProduct(reportDeps(), actor, input))],
  },
  {
    slug: "zones-and-technicians",
    number: 6,
    title: "Zonas y técnicos",
    summary: "Ventas, cobros y deuda comparados entre zonas y entre técnicos.",
    area: "sales",
    filters: ["campaign"],
    requires: [],
    landscape: false,
    notes: ["Montos en US$", "Zona: la del cliente hoy", "% cobrado: cobrado sobre ventas netas"],
    load: async (actor, input) =>
      zonesAndTechniciansSections(await zonesAndTechnicians(reportDeps(), actor, input)),
  },
  {
    slug: "returns-and-transfers",
    number: 7,
    title: "Devoluciones y traspasos",
    summary: "Lo que los clientes devolvieron y lo que pasó de una campaña a la siguiente.",
    area: "sales",
    filters: ["campaign", "technician", "zone", "customer", "product", "from", "to"],
    requires: [],
    landscape: true,
    notes: ["Montos en US$", "Un traspaso aparece en la campaña que deja y en la que llega"],
    load: async (actor, input, filter) =>
      returnsAndTransfersSections(await returnsAndTransfers(reportDeps(), actor, input), filter),
  },
  {
    slug: "bonuses-and-samples",
    number: 8,
    title: "Bonificaciones y muestras",
    summary: "Producto entregado sin cargo, con su motivo y su valor comercial.",
    area: "sales",
    filters: ["campaign", "technician", "zone", "customer", "product", "from", "to"],
    requires: [],
    landscape: true,
    notes: ["Valor comercial en US$: cantidad por precio unitario"],
    load: async (actor, input, filter) => [
      bonusesAndSamplesSection(await bonusesAndSamples(reportDeps(), actor, input), filter),
    ],
  },
];

export function findReport(slug: string): ReportEntry | undefined {
  return REPORTS.find((report) => report.slug === slug);
}

/** Whether the actor may open it; its use case checks again. */
export function canSeeReport(actor: Actor, report: ReportEntry): boolean {
  return can(actor, "reports.view") && report.requires.every((permission) => can(actor, permission));
}
