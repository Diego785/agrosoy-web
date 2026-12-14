import { z } from "zod";
import type { FileStore, StoredFile } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { editableReport, reportLabel, visibleReport } from "./report-access";
import type { ExpenseReport, ExpenseReportRepository, TravelExpense } from "./travel-ports";

export type ExpenseReceiptDeps = {
  reports: Pick<ExpenseReportRepository, "findById" | "findExpense">;
  files: FileStore;
  audit: AuditTrail;
};

/** The receipt's photo, for whoever may see the report (D67, D68). */
export async function expenseReceiptFile(
  deps: Pick<ExpenseReceiptDeps, "reports" | "files">,
  actor: Actor,
  expenseId: unknown,
): Promise<StoredFile> {
  const id = validateInput(z.uuid(), expenseId);
  const found = await deps.reports.findExpense(id);
  if (!found) throw new DomainError("NOT_FOUND", { entity: "travel_expense", id });
  await visibleReport(deps.reports, actor, found.reportId);
  const file = await deps.files.read("expense_receipt", id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "stored_file", id });
  return file;
}

/**
 * The technician photographs the receipt while the report is a draft, and administration while it
 * isn't paid (D68); a new photo replaces the old.
 */
export async function attachExpenseReceipt(
  deps: ExpenseReceiptDeps,
  actor: Actor,
  expenseId: unknown,
  photo: unknown,
): Promise<void> {
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  const { replaced } = await deps.files.replace("expense_receipt", expense.id, validPhoto(photo), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.attach_receipt",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), expenseId: expense.id, replaced },
  });
}

export async function removeExpenseReceipt(
  deps: ExpenseReceiptDeps,
  actor: Actor,
  expenseId: unknown,
): Promise<void> {
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  if (!(await deps.files.remove("expense_receipt", expense.id))) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.remove_receipt",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), expenseId: expense.id },
  });
}

async function editableExpense(
  reports: ExpenseReceiptDeps["reports"],
  actor: Actor,
  expenseId: unknown,
): Promise<{ report: ExpenseReport; expense: TravelExpense }> {
  const id = validateInput(z.uuid(), expenseId);
  const found = await reports.findExpense(id);
  if (!found) throw new DomainError("NOT_FOUND", { entity: "travel_expense", id });
  return { report: await editableReport(reports, actor, found.reportId), expense: found.expense };
}
