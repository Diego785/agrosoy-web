import type { CaseStage, CaseStatus, InstallmentKind, InstallmentStatus } from "../domain/legal-case";

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  in_progress: "En proceso",
  agreement: "Con acuerdo",
  settled: "Cerrado",
  defaulted: "Acuerdo incumplido",
};

export const CASE_STATUS_VARIANTS: Record<CaseStatus, "info" | "success" | "secondary" | "destructive"> = {
  in_progress: "info",
  agreement: "success",
  settled: "secondary",
  defaulted: "destructive",
};

export const CASE_STAGE_LABELS: Record<CaseStage, string> = {
  verbal: "Acuerdo de palabra",
  document: "Con documento firmado",
  trial: "En juicio",
  frozen: "Cuentas congeladas",
};

export const INSTALLMENT_KIND_LABELS: Record<InstallmentKind, string> = {
  capital: "Capital",
  interest: "Interés",
};

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  pending: "Pendiente",
  partial: "Pago parcial",
  paid: "Pagada",
  overdue: "Vencida",
};

export const INSTALLMENT_STATUS_VARIANTS: Record<
  InstallmentStatus,
  "secondary" | "warning" | "success" | "destructive"
> = {
  pending: "secondary",
  partial: "warning",
  paid: "success",
  overdue: "destructive",
};
