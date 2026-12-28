import "server-only";
import { legalDeps } from "@/modules/legal-collection/presentation/legal-deps";
import type { Actor } from "@/shared/application/actor";
import { can, type Permission } from "@/shared/application/permissions";
import { getDb } from "@/shared/infrastructure/db/client";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import { income } from "../application/income-report";
import { customerStatus, receivables, zonesAndTechnicians } from "../application/receivables-reports";
import { bonusesAndSamples, returnsAndTransfers, salesByProduct } from "../application/sales-line-reports";
import { countDifferences } from "../application/count-differences-report";
import { legalCollectedReport, legalCollectionReport } from "../application/legal-collection-report";
import { purchasesReport } from "../application/purchases-report";
import { expiringLots, kardexReport, stockReport } from "../application/stock-reports";
import { technicianSummary } from "../application/technician-summary";
import { travelAllowances, vehicleCosts } from "../application/travel-reports";
import {
  countDifferencesSections,
  expiringSections,
  kardexSections,
  purchasesSections,
  stockSections,
} from "./inventory-report-tables";
import {
  customerStatusSections,
  receivablesSection,
  zonesAndTechniciansSections,
} from "./receivables-report-tables";
import { legalCollectedSection, legalCollectionSections } from "./legal-report-tables";
import { inventoryReportDeps, reportDeps, travelReportDeps } from "./report-deps";
import type { ReportSection } from "./report-table";
import {
  bonusesAndSamplesSection,
  incomeSection,
  productSalesSection,
  returnsAndTransfersSections,
} from "./sales-report-tables";
import { technicianSummarySection } from "./technician-summary-report";
import { travelAllowancesSection, vehicleCostsSection } from "./travel-report-tables";

export type ReportArea = "sales" | "inventory" | "travel";

export const REPORT_AREAS: Record<ReportArea, string> = {
  sales: "Ventas y cobranzas",
  inventory: "Inventario y compras",
  travel: "Viáticos",
};

export type ReportEntry = {
  slug: string;
  /** Its number in the proposal's list (M11); 15 came with travel allowances (D68), 16 with legal collection (D74). */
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
  /** What an empty report says, when the usual "try other filters" doesn't fit. */
  empty?: (filter: ReportFilter) => { title: string; hint: string } | undefined;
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
    notes: [
      "Montos en US$",
      "% cobrado: cobrado sobre ventas netas",
      "Lo que pasó a cobranza legal va aparte, sin técnico",
    ],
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
      "Lo que pasó a cobranza legal va aparte, sin técnico",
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
    notes: [
      "Montos en US$",
      "Zona: la del cliente hoy",
      "% cobrado: cobrado sobre ventas netas",
      "A favor: lo que los clientes pagaron de más; no descuenta la deuda de otros",
      "Lo que pasó a cobranza legal va aparte, sin técnico",
    ],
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
  {
    slug: "legal-collection",
    number: 16,
    title: "Cobranza legal",
    summary:
      "Los casos del departamento legal: lo que debe cada cliente, su acuerdo de pago y las cuotas vencidas.",
    area: "sales",
    filters: ["campaign", "technician", "customer"],
    requires: ["legal.view"],
    landscape: true,
    notes: [
      "Montos en US$, y en Bs al tipo de cambio de cada caso",
      "Interés por día hasta hoy",
      "Con acuerdo, los pagos cubren primero el capital",
    ],
    load: async (actor, input) =>
      legalCollectionSections(await legalCollectionReport(legalDeps(getDb()), actor, input)),
    empty: () => ({ title: "Sin casos", hint: "Ningún caso de cobranza legal con esos filtros." }),
  },
  {
    slug: "legal-collected",
    number: 17,
    title: "Cobrado en cobranza legal",
    summary: "Lo que pagaron los clientes en cobranza legal: capital recuperado e interés, por separado.",
    area: "sales",
    filters: ["campaign", "customer", "from", "to"],
    requires: ["legal.view"],
    landscape: false,
    notes: [
      "Montos en US$",
      "Cuenta los pagos desde que el cliente pasó a cobranza legal",
      "Un pago que cubre dos campañas cuenta en cada una",
    ],
    load: async (actor, input) => {
      const rows = await legalCollectedReport(legalDeps(getDb()), actor, input);
      return rows.length > 0 ? [legalCollectedSection(rows)] : [];
    },
    empty: () => ({ title: "Sin pagos", hint: "No hay pagos de cobranza legal en esas fechas." }),
  },
  {
    slug: "stock",
    number: 9,
    title: "Stock por almacén",
    summary:
      "Lo que hay en cada almacén por lote, lo que está en tránsito y lo que tiene cada técnico, con los retiros por confirmar.",
    area: "inventory",
    filters: ["warehouse", "product"],
    requires: ["inventory.view"],
    landscape: true,
    notes: [
      "Cantidades en la unidad de venta de cada presentación",
      "Lo que tiene cada técnico se muestra entero, venga del almacén que venga",
    ],
    load: async (actor, input, filter) =>
      stockSections(await stockReport(inventoryReportDeps(), actor, input), filter),
  },
  {
    slug: "kardex",
    number: 10,
    title: "Kardex",
    summary: "Cada entrada y salida de un almacén, con el saldo después de cada una.",
    area: "inventory",
    filters: ["warehouse", "product", "from", "to"],
    requires: ["inventory.view"],
    landscape: true,
    notes: ["Cantidades en la unidad de venta de cada presentación"],
    load: async (actor, input) => kardexSections(await kardexReport(inventoryReportDeps(), actor, input)),
    empty: (filter) =>
      filter.warehouse
        ? undefined
        : { title: "Elige un almacén", hint: "El kardex muestra los movimientos de un almacén." },
  },
  {
    slug: "expiring",
    number: 11,
    title: "Productos por vencer",
    summary: "Lotes vencidos y los que vencen en 30, 60 y 90 días, por almacén.",
    area: "inventory",
    filters: ["warehouse", "product"],
    requires: ["inventory.view"],
    landscape: true,
    notes: ["Cantidades en la unidad de venta de cada presentación", "Días contados desde hoy"],
    load: async (actor, input, filter) =>
      expiringSections(await expiringLots(inventoryReportDeps(), actor, input), filter),
    empty: () => ({ title: "Nada por vencer", hint: "Ningún lote vence en los próximos 90 días." }),
  },
  {
    slug: "count-differences",
    number: 12,
    title: "Diferencias de inventario",
    summary: "Faltantes y sobrantes de cada conteo aprobado, por almacén y por quién contó.",
    area: "inventory",
    filters: ["warehouse", "product", "from", "to"],
    requires: ["inventory.view"],
    landscape: true,
    notes: [
      "Sin el conteo inicial de cada almacén: lo que encontró es su stock de apertura",
      "Litros y kilos según el contenido de cada presentación",
    ],
    load: async (actor, input, filter) =>
      countDifferencesSections(await countDifferences(inventoryReportDeps(), actor, input), filter),
  },
  {
    slug: "purchases",
    number: 13,
    title: "Compras",
    summary: "Lo comprado a cada proveedor y el costo de cada producto entre proveedores y períodos.",
    area: "inventory",
    filters: ["period", "supplier", "product", "warehouse", "from", "to"],
    requires: ["purchases.manage"],
    landscape: true,
    notes: ["Montos en US$", "Costo promedio: total sobre cantidad", "Sin compras anuladas"],
    load: async (actor, input, filter) =>
      purchasesSections(await purchasesReport(inventoryReportDeps(), actor, input), filter),
  },
  {
    slug: "travel-allowances",
    number: 14,
    title: "Viáticos",
    summary:
      "Lo gastado por cada técnico en cada categoría, por semana o por mes, y cuánto le queda de su límite.",
    area: "travel",
    filters: ["period", "technician", "from", "to"],
    requires: ["travel.report"],
    landscape: true,
    notes: [
      "Montos en Bs, de los informes ya enviados",
      "Por mes: diferencia con el límite del técnico; en negativo, lo que se pasó",
      "Lo que pagó Agrosoil no cuenta para el límite",
    ],
    load: async (actor, input, filter) => [
      travelAllowancesSection(await travelAllowances(travelReportDeps(), actor, input), filter),
    ],
  },
  {
    slug: "vehicle-costs",
    number: 15,
    title: "Costo de vehículos",
    summary: "Mantenimiento y accesorios de cada vehículo por mes, los haya pagado el técnico o Agrosoil.",
    area: "travel",
    filters: ["from", "to"],
    requires: ["travel.manage"],
    landscape: false,
    notes: ["Montos en Bs, de los informes ya enviados y de Gastos de vehículos"],
    load: async (actor, input) => [vehicleCostsSection(await vehicleCosts(travelReportDeps(), actor, input))],
  },
];

export function findReport(slug: string): ReportEntry | undefined {
  return REPORTS.find((report) => report.slug === slug);
}

/** Whether the actor may open it; its use case checks again. */
export function canSeeReport(actor: Actor, report: ReportEntry): boolean {
  return can(actor, "reports.view") && report.requires.every((permission) => can(actor, permission));
}
