import "server-only";
import type { Actor } from "@/shared/application/actor";
import { reportFilterFor, seesEveryone, type ReportFilter } from "../application/report-filter";
import type { ReportEntry } from "./report-catalog";
import { describeFilter, loadReportOptions, type ReportOptions } from "./report-scope";
import type { ReportResult } from "./report-table";

type SearchValues = Record<string, string | string[] | undefined>;

/** The URL's filters as a report reads them: one value each. */
export function filterInput(params: SearchValues | URLSearchParams): Record<string, string | undefined> {
  const entries = params instanceof URLSearchParams ? [...params] : Object.entries(params);
  return Object.fromEntries(entries.map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
}

/**
 * Runs a report for the screen, Excel and PDF alike (D62): its sections, what they cover, and the
 * filters' choices. Someone who sees only their own figures has no technician to choose.
 */
export async function runReport(
  report: ReportEntry,
  actor: Actor,
  input: Record<string, string | undefined>,
): Promise<{ result: ReportResult; filter: ReportFilter; options: ReportOptions; ownFigures: boolean }> {
  const filter = reportFilterFor(actor, input);
  const ownFigures = !seesEveryone(actor);
  const [sections, loaded] = await Promise.all([
    report.load(actor, input, filter),
    loadReportOptions(report.filters),
  ]);
  const options = ownFigures ? { ...loaded, technicians: [{ id: actor.id, label: actor.name }] } : loaded;
  return {
    result: { scope: [...describeFilter(filter, report.filters, options), ...report.notes], sections },
    filter,
    options,
    ownFigures,
  };
}
