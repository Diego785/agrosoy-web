"use server";

import { revalidatePath } from "next/cache";
import { photoFromForm } from "@/modules/files/presentation/photo-response";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import { registerReturn, registerTransfer } from "../application/note-follow-ups";
import { correctImportedNote } from "../application/note-corrections";
import { setNoteInvoice } from "../application/note-invoices";
import { attachSignedCopy, removeSignedCopy } from "../application/note-signed-copy";
import { confirmNote, setNextNoteNumber, voidNote } from "../application/note-lifecycle";
import type {
  ConfirmNoteInput,
  DraftNoteInput,
  NextNoteNumberInput,
  NoteInvoiceInput,
  ReturnInput,
  TransferInput,
  VoidNoteInput,
} from "../application/note-schemas";
import { createDraftNote, discardDraftNote, updateDraftNote } from "../application/note-use-cases";
import { noteDeps as deps, signedCopyDeps } from "./note-deps";
import { notePath, NOTES_PATH } from "./note-routes";

export async function createDraftNoteAction(input: DraftNoteInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => createDraftNote(deps(tx), actor, input));
    revalidatePath(NOTES_PATH, "layout");
    return created;
  });
}

export async function updateDraftNoteAction(
  noteId: string,
  input: DraftNoteInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateDraftNote(deps(tx), actor, noteId, input));
    revalidatePath(NOTES_PATH, "layout");
    return null;
  });
}

export async function discardDraftNoteAction(noteId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => discardDraftNote(deps(tx), actor, noteId));
    revalidatePath(NOTES_PATH, "layout");
    return null;
  });
}

export async function confirmNoteAction(
  noteId: string,
  input: ConfirmNoteInput,
): Promise<ActionResult<{ number: number; receiptNumber: number | null }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const confirmed = await withTransaction((tx) => confirmNote(deps(tx), actor, noteId, input));
    revalidatePath(NOTES_PATH, "layout");
    return confirmed;
  });
}

export async function voidNoteAction(noteId: string, input: VoidNoteInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidNote(deps(tx), actor, noteId, input));
    revalidatePath(NOTES_PATH, "layout");
    return null;
  });
}

export async function setNoteInvoiceAction(
  noteId: string,
  input: NoteInvoiceInput,
): Promise<ActionResult<{ updated: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => setNoteInvoice(deps(tx), actor, noteId, input));
    // Statements show the invoice beside its note.
    revalidatePath("/", "layout");
    return result;
  });
}

export async function setNextNoteNumberAction(input: NextNoteNumberInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setNextNoteNumber(deps(tx), actor, input));
    revalidatePath(NOTES_PATH);
    return null;
  });
}

export async function registerReturnAction(
  input: ReturnInput,
): Promise<ActionResult<{ id: string; number: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const registered = await withTransaction((tx) => registerReturn(deps(tx), actor, input));
    revalidatePath("/", "layout");
    return registered;
  });
}

export async function registerTransferAction(
  input: TransferInput,
): Promise<ActionResult<{ id: string; number: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const registered = await withTransaction((tx) => registerTransfer(deps(tx), actor, input));
    revalidatePath("/", "layout");
    return registered;
  });
}

export async function correctImportedNoteAction(noteId: string, input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => correctImportedNote(deps(tx), actor, noteId, input));
    // The note, its customer's statement and the sheet's conciliation all change.
    revalidatePath("/", "layout");
    return null;
  });
}

export async function attachSignedCopyAction(noteId: string, data: FormData): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    const photo = await photoFromForm(data);
    await withTransaction((tx) => attachSignedCopy(signedCopyDeps(tx), actor, noteId, photo));
    revalidatePath(notePath(noteId));
    return null;
  });
}

export async function removeSignedCopyAction(noteId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => removeSignedCopy(signedCopyDeps(tx), actor, noteId));
    revalidatePath(notePath(noteId));
    return null;
  });
}
