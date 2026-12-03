import { z } from "zod";
import type { FileStore, StoredFile, StoredFileInfo } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import type { PaymentRepository, PaymentView } from "./collection-ports";

export type PaymentProofDeps = {
  payments: Pick<PaymentRepository, "findById">;
  files: FileStore;
  audit: AuditTrail;
};

async function recordedPayment(
  payments: PaymentProofDeps["payments"],
  paymentId: unknown,
): Promise<PaymentView> {
  const id = validateInput(z.uuid(), paymentId);
  const payment = await payments.findById(id);
  if (!payment) throw new DomainError("NOT_FOUND", { entity: "payment", id });
  if (payment.status !== "recorded") throw new DomainError("INVALID_STATE", { reason: "voided" });
  return payment;
}

/** The photo of the payment's proof (M6): a transfer, a deposit slip, a check; null without one. */
export async function paymentProofOf(
  deps: Pick<PaymentProofDeps, "files">,
  actor: Actor,
  paymentId: unknown,
): Promise<StoredFileInfo | null> {
  assertCan(actor, "payments.manage");
  return (await deps.files.find("payment_proof", validateInput(z.uuid(), paymentId))) ?? null;
}

/** The photo itself, served by the receipt's own address to whoever handles payments (D67). */
export async function paymentProofFile(
  deps: Pick<PaymentProofDeps, "files">,
  actor: Actor,
  paymentId: unknown,
): Promise<StoredFile> {
  assertCan(actor, "payments.manage");
  const id = validateInput(z.uuid(), paymentId);
  const file = await deps.files.read("payment_proof", id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "payment_proof", id });
  return file;
}

/** Keeps the photo of the payment's proof, replacing the one it had. A voided payment keeps its own. */
export async function attachPaymentProof(
  deps: PaymentProofDeps,
  actor: Actor,
  paymentId: unknown,
  photo: unknown,
): Promise<void> {
  assertCan(actor, "payments.manage");
  const payment = await recordedPayment(deps.payments, paymentId);
  const { replaced } = await deps.files.replace("payment_proof", payment.id, validPhoto(photo), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.attach_payment_proof",
    entityType: "payment",
    entityId: payment.id,
    payload: { number: payment.receiptNumber, replaced },
  });
}

export async function removePaymentProof(
  deps: PaymentProofDeps,
  actor: Actor,
  paymentId: unknown,
): Promise<void> {
  assertCan(actor, "payments.manage");
  const payment = await recordedPayment(deps.payments, paymentId);
  if (!(await deps.files.remove("payment_proof", payment.id))) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.remove_payment_proof",
    entityType: "payment",
    entityId: payment.id,
    payload: { number: payment.receiptNumber },
  });
}
