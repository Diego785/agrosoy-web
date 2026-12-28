import { z } from "zod";
import type { FileStore, StoredFile, StoredFileInfo } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import type { LegalCaseRepository } from "./legal-ports";

export type MemorialPhotoDeps = {
  cases: Pick<LegalCaseRepository, "findById">;
  files: FileStore;
  audit: AuditTrail;
};

async function caseOf(cases: MemorialPhotoDeps["cases"], caseId: unknown) {
  const id = validateInput(z.uuid(), caseId);
  const record = await cases.findById(id);
  if (!record) throw new DomainError("NOT_FOUND", { entity: "legal_case", id });
  return record;
}

/** The photo of the case's memorial or ruling (D74); null without one. */
export async function memorialPhotoOf(
  deps: Pick<MemorialPhotoDeps, "files">,
  actor: Actor,
  caseId: unknown,
): Promise<StoredFileInfo | null> {
  assertCan(actor, "legal.manage");
  return (await deps.files.find("legal_memorial", validateInput(z.uuid(), caseId))) ?? null;
}

/** The photo itself, served by the case's own address to whoever manages legal collection (D67). */
export async function memorialPhotoFile(
  deps: Pick<MemorialPhotoDeps, "files">,
  actor: Actor,
  caseId: unknown,
): Promise<StoredFile> {
  assertCan(actor, "legal.manage");
  const id = validateInput(z.uuid(), caseId);
  const file = await deps.files.read("legal_memorial", id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "legal_memorial", id });
  return file;
}

export async function attachMemorialPhoto(
  deps: MemorialPhotoDeps,
  actor: Actor,
  caseId: unknown,
  photo: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const record = await caseOf(deps.cases, caseId);
  const { replaced } = await deps.files.replace("legal_memorial", record.id, validPhoto(photo), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.attach_memorial",
    entityType: "customer",
    entityId: record.customerId,
    payload: { caseId: record.id, replaced },
  });
}

export async function removeMemorialPhoto(
  deps: MemorialPhotoDeps,
  actor: Actor,
  caseId: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const record = await caseOf(deps.cases, caseId);
  if (!(await deps.files.remove("legal_memorial", record.id))) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.remove_memorial",
    entityType: "customer",
    entityId: record.customerId,
    payload: { caseId: record.id },
  });
}
