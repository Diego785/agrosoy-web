import { z } from "zod";
import type { FileStore, StoredFile } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { RECEIPT_SIDES, type ReceiptSide } from "../domain/expense-report";
import { editableReport, reportLabel, visibleReport } from "./report-access";
import type { ExpenseReport, ExpenseReportRepository, TravelExpense } from "./travel-ports";

export type ExpenseReceiptDeps = {
  reports: Pick<ExpenseReportRepository, "findById" | "findExpense">;
  files: FileStore;
  audit: AuditTrail;
};

const sideSchema = z.enum(RECEIPT_SIDES).default("front");

/** Where each side of an expense's receipt is kept (D67). */
export function expenseReceiptKind(side: ReceiptSide) {
  return side === "back" ? "expense_receipt_back" : "expense_receipt";
}

/** The receipt's photo, front or back, for whoever may see the report (D67, D68). */
export async function expenseReceiptFile(
  deps: Pick<ExpenseReceiptDeps, "reports" | "files">,
  actor: Actor,
  expenseId: unknown,
  side?: unknown,
): Promise<StoredFile> {
  const id = validateInput(z.uuid(), expenseId);
  const kind = expenseReceiptKind(validateInput(sideSchema, side));
  const found = await deps.reports.findExpense(id);
  if (!found) throw new DomainError("NOT_FOUND", { entity: "travel_expense", id });
  await visibleReport(deps.reports, actor, found.reportId);
  const file = await deps.files.read(kind, id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "stored_file", id });
  return file;
}

/**
 * The technician photographs the receipt while the report is a draft, and administration while it
 * isn't paid (D68); a new photo replaces the old. The back goes once the front is there.
 */
export async function attachExpenseReceipt(
  deps: ExpenseReceiptDeps,
  actor: Actor,
  expenseId: unknown,
  photo: unknown,
  side?: unknown,
): Promise<void> {
  const chosen = validateInput(sideSchema, side);
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  if (chosen === "back" && !expense.receiptId) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { root: ["Primero sube la foto del frente de la factura."] },
    });
  }
  const { replaced } = await deps.files.replace(
    expenseReceiptKind(chosen),
    expense.id,
    validPhoto(photo),
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.attach_receipt",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), expenseId: expense.id, side: chosen, replaced },
  });
}

/** Without its front, the back goes too: it would be left on its own. */
export async function removeExpenseReceipt(
  deps: ExpenseReceiptDeps,
  actor: Actor,
  expenseId: unknown,
  side?: unknown,
): Promise<void> {
  const chosen = validateInput(sideSchema, side);
  const { report, expense } = await editableExpense(deps.reports, actor, expenseId);
  const removed = await deps.files.remove(expenseReceiptKind(chosen), expense.id);
  if (chosen === "front") await deps.files.remove(expenseReceiptKind("back"), expense.id);
  if (!removed) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.remove_receipt",
    entityType: "expense_report",
    entityId: report.id,
    payload: { name: reportLabel(report), expenseId: expense.id, side: chosen },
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
