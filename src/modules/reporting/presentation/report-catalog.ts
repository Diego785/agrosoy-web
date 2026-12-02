import "server-only";
import type { Actor } from "@/shared/application/actor";
import { can, type Permission } from "@/shared/application/permissions";
import type { ReportFilter, ReportFilterKey } from "../application/report-filter";
import { technicianSummary } from "../application/technician-summary";
import { reportDeps } from "./report-deps";
import type { ReportSection } from "./report-table";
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
];

export function findReport(slug: string): ReportEntry | undefined {
  return REPORTS.find((report) => report.slug === slug);
}

/** Whether the actor may open it; its use case checks again. */
export function canSeeReport(actor: Actor, report: ReportEntry): boolean {
  return can(actor, "reports.view") && report.requires.every((permission) => can(actor, permission));
}
