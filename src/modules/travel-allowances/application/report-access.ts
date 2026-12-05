import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import type { ExpenseReport, ExpenseReportRepository } from "./travel-ports";

/** Management and administration see, approve and pay everyone's reports (D68). */
export function managesTravel(actor: Actor): boolean {
  return can(actor, "travel.manage");
}

/** A technician sees their own reports; whoever manages travel allowances sees them all. */
export async function visibleReport(
  reports: Pick<ExpenseReportRepository, "findById">,
  actor: Actor,
  reportId: unknown,
): Promise<ExpenseReport> {
  if (!managesTravel(actor)) assertCan(actor, "travel.report");
  const id = validateInput(z.uuid(), reportId);
  const report = await reports.findById(id);
  if (!report) throw new DomainError("NOT_FOUND", { entity: "expense_report", id });
  if (!managesTravel(actor) && report.technician.id !== actor.id) {
    throw new DomainError("FORBIDDEN", { entity: "expense_report", id });
  }
  return report;
}

/** Only the technician changes their report, and only while it is a draft (D30). */
export async function ownDraft(
  reports: Pick<ExpenseReportRepository, "findById">,
  actor: Actor,
  reportId: unknown,
): Promise<ExpenseReport> {
  assertCan(actor, "travel.report");
  const id = validateInput(z.uuid(), reportId);
  const report = await reports.findById(id);
  if (!report) throw new DomainError("NOT_FOUND", { entity: "expense_report", id });
  if (report.technician.id !== actor.id) throw new DomainError("FORBIDDEN", { entity: "expense_report", id });
  if (report.status !== "draft") throw new DomainError("INVALID_STATE", { status: report.status });
  return report;
}

export function isOwnDraft(actor: Actor, report: Pick<ExpenseReport, "technician" | "status">): boolean {
  return report.status === "draft" && report.technician.id === actor.id && can(actor, "travel.report");
}

/** "Favio Añez, semana del 30/11/2026": how the change log names a report. */
export function reportLabel(report: { technician: { name: string }; weekStart: string }): string {
  return `${report.technician.name}, semana del ${report.weekStart.split("-").reverse().join("/")}`;
}
