import { z } from "zod";
import type { FileStore, StoredFile, StoredFileInfo } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import type { NoteRepository, NoteView } from "./note-ports";

export type SignedCopyDeps = {
  notes: Pick<NoteRepository, "findById">;
  files: FileStore;
  audit: AuditTrail;
};

async function confirmedNote(notes: SignedCopyDeps["notes"], noteId: unknown): Promise<NoteView> {
  const id = validateInput(z.uuid(), noteId);
  const note = await notes.findById(id);
  if (!note) throw new DomainError("NOT_FOUND", { entity: "delivery_note", id });
  // The customer signs the paper of a note that was delivered: not a draft, nor a voided one.
  if (note.status !== "confirmed") throw new DomainError("INVALID_STATE", { reason: "not_confirmed" });
  return note;
}

const auditNumber = (note: NoteView) => note.number ?? note.imported?.sheetNumber ?? null;

/** The photo of the note's signed paper copy (M5), for whoever sees the note; null without one. */
export async function signedCopyOf(
  deps: Pick<SignedCopyDeps, "files">,
  actor: Actor,
  noteId: unknown,
): Promise<StoredFileInfo | null> {
  assertCan(actor, "notes.view");
  return (await deps.files.find("signed_copy", validateInput(z.uuid(), noteId))) ?? null;
}

/** The photo itself, served by the note's own address so only whoever sees notes gets it (D67). */
export async function signedCopyFile(
  deps: Pick<SignedCopyDeps, "files">,
  actor: Actor,
  noteId: unknown,
): Promise<StoredFile> {
  assertCan(actor, "notes.view");
  const id = validateInput(z.uuid(), noteId);
  const file = await deps.files.read("signed_copy", id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "signed_copy", id });
  return file;
}

/**
 * Keeps the photo of the paper copy the customer signed, replacing the one the note had: whoever
 * writes notes takes it at delivery (M5). Imported notes take one too.
 */
export async function attachSignedCopy(
  deps: SignedCopyDeps,
  actor: Actor,
  noteId: unknown,
  photo: unknown,
): Promise<void> {
  assertCan(actor, "notes.manage");
  const note = await confirmedNote(deps.notes, noteId);
  const { replaced } = await deps.files.replace("signed_copy", note.id, validPhoto(photo), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "sales.attach_signed_copy",
    entityType: "delivery_note",
    entityId: note.id,
    payload: { number: auditNumber(note), replaced },
  });
}

export async function removeSignedCopy(deps: SignedCopyDeps, actor: Actor, noteId: unknown): Promise<void> {
  assertCan(actor, "notes.manage");
  const note = await confirmedNote(deps.notes, noteId);
  if (!(await deps.files.remove("signed_copy", note.id))) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "sales.remove_signed_copy",
    entityType: "delivery_note",
    entityId: note.id,
    payload: { number: auditNumber(note) },
  });
}
