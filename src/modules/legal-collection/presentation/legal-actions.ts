"use server";

import { revalidatePath } from "next/cache";
import { photoFromForm } from "@/modules/files/presentation/photo-response";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb, withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type {
  AgreementInput,
  CancelAgreementInput,
  CloseCaseInput,
  OpenCaseInput,
  PastInterestInput,
  UpdateCaseInput,
} from "../application/legal-schemas";
import {
  agreementStart,
  cancelAgreement,
  chargePastInterest,
  closeLegalCase,
  openLegalCase,
  recordAgreement,
  updateLegalCase,
} from "../application/legal-use-cases";
import { attachMemorialPhoto, removeMemorialPhoto } from "../application/memorial-photo";
import { legalDeps, memorialPhotoDeps } from "./legal-deps";
import { legalCasePath } from "./legal-routes";

// Charges and agreements change balances shown on statements, portfolios and reports.
const refresh = () => revalidatePath("/", "layout");

export async function openLegalCaseAction(input: OpenCaseInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => openLegalCase(legalDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function updateLegalCaseAction(
  caseId: string,
  input: UpdateCaseInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateLegalCase(legalDeps(tx), actor, caseId, input));
    refresh();
    return null;
  });
}

/** The capital and interest owed right before a day, for the agreement form when its date changes. */
export async function agreementStartAction(
  caseId: string,
  agreedOn: string,
): Promise<ActionResult<Awaited<ReturnType<typeof agreementStart>>>> {
  return runAction(async () => {
    const actor = await requireActor();
    return agreementStart(legalDeps(getDb()), actor, caseId, agreedOn);
  });
}

export async function chargePastInterestAction(
  caseId: string,
  input: PastInterestInput,
): Promise<ActionResult<{ charged: number; waived: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => chargePastInterest(legalDeps(tx), actor, caseId, input));
    refresh();
    return result;
  });
}

export async function recordAgreementAction(
  caseId: string,
  input: AgreementInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => recordAgreement(legalDeps(tx), actor, caseId, input));
    refresh();
    return created;
  });
}

export async function cancelAgreementAction(
  caseId: string,
  input: CancelAgreementInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => cancelAgreement(legalDeps(tx), actor, caseId, input));
    refresh();
    return null;
  });
}

export async function closeLegalCaseAction(
  caseId: string,
  input: CloseCaseInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => closeLegalCase(legalDeps(tx), actor, caseId, input));
    refresh();
    return null;
  });
}

export async function attachMemorialPhotoAction(caseId: string, data: FormData): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    const photo = await photoFromForm(data);
    await withTransaction((tx) => attachMemorialPhoto(memorialPhotoDeps(tx), actor, caseId, photo));
    revalidatePath(legalCasePath(caseId));
    return null;
  });
}

export async function removeMemorialPhotoAction(caseId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => removeMemorialPhoto(memorialPhotoDeps(tx), actor, caseId));
    revalidatePath(legalCasePath(caseId));
    return null;
  });
}
