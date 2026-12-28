"use server";

import { revalidatePath } from "next/cache";
import { photoFromForm } from "@/modules/files/presentation/photo-response";
import { requireActor } from "@/modules/identity/presentation/current-user";
import type { Actor } from "@/shared/application/actor";
import { getDb, withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import {
  agreementStart,
  cancelAgreement,
  recordAgreement,
  type AgreementStart,
} from "../application/legal-agreements";
import {
  fixInterest,
  previewInterest,
  resumeInterest,
  setInterestStart,
  voidInterest,
  type InterestPreview,
} from "../application/legal-interest";
import type {
  AddAccountsInput,
  AgreementInput,
  FixInterestInput,
  InterestStartInput,
  OpenCaseInput,
  ReasonInput,
  UpdateCaseInput,
} from "../application/legal-schemas";
import {
  addAccounts,
  closeLegalCase,
  openLegalCase,
  removeCampaign,
  removeLegalCase,
  updateLegalCase,
  type LegalDeps,
} from "../application/legal-use-cases";
import { attachMemorialPhoto, removeMemorialPhoto } from "../application/memorial-photo";
import { legalDeps, memorialPhotoDeps } from "./legal-deps";
import { legalCasePath } from "./legal-routes";

/** Runs a command in a transaction; charges and agreements change statements, portfolios and reports. */
function command<T>(run: (deps: LegalDeps, actor: Actor) => Promise<T>): Promise<ActionResult<T>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => run(legalDeps(tx), actor));
    revalidatePath("/", "layout");
    return result;
  });
}

const done = async (work: Promise<unknown>) => {
  await work;
  return null;
};

export async function openLegalCaseAction(input: OpenCaseInput): Promise<ActionResult<{ id: string }>> {
  return command((deps, actor) => openLegalCase(deps, actor, input));
}

export async function addAccountsAction(
  caseId: string,
  input: AddAccountsInput,
): Promise<ActionResult<null>> {
  return command((deps, actor) => done(addAccounts(deps, actor, caseId, input)));
}

export async function updateLegalCaseAction(
  caseId: string,
  input: UpdateCaseInput,
): Promise<ActionResult<null>> {
  return command((deps, actor) => done(updateLegalCase(deps, actor, caseId, input)));
}

export async function removeCampaignAction(caseId: string, campaignId: string): Promise<ActionResult<null>> {
  return command((deps, actor) => done(removeCampaign(deps, actor, caseId, campaignId)));
}

/** What a campaign's interest gives up to a day, for the form that fixes it. */
export async function previewInterestAction(
  caseId: string,
  input: { campaignId: string; throughOn: string },
): Promise<ActionResult<InterestPreview>> {
  return runAction(async () => previewInterest(legalDeps(getDb()), await requireActor(), caseId, input));
}

export async function fixInterestAction(
  caseId: string,
  input: FixInterestInput,
): Promise<ActionResult<null>> {
  return command((deps, actor) => done(fixInterest(deps, actor, caseId, input)));
}

export async function resumeInterestAction(caseId: string, campaignId: string): Promise<ActionResult<null>> {
  return command((deps, actor) => done(resumeInterest(deps, actor, caseId, campaignId)));
}

export async function setInterestStartAction(
  caseId: string,
  input: InterestStartInput,
): Promise<ActionResult<null>> {
  return command((deps, actor) => done(setInterestStart(deps, actor, caseId, input)));
}

export async function voidInterestAction(
  caseId: string,
  interestId: string,
  input: ReasonInput,
): Promise<ActionResult<null>> {
  return command((deps, actor) => done(voidInterest(deps, actor, caseId, interestId, input)));
}

/** The capital and interest owed on a day, for the agreement form when its date changes. */
export async function agreementStartAction(
  caseId: string,
  agreedOn: string,
): Promise<ActionResult<AgreementStart>> {
  return runAction(async () => agreementStart(legalDeps(getDb()), await requireActor(), caseId, agreedOn));
}

export async function recordAgreementAction(
  caseId: string,
  input: AgreementInput,
): Promise<ActionResult<{ id: string }>> {
  return command((deps, actor) => recordAgreement(deps, actor, caseId, input));
}

export async function cancelAgreementAction(caseId: string, input: ReasonInput): Promise<ActionResult<null>> {
  return command((deps, actor) => done(cancelAgreement(deps, actor, caseId, input)));
}

export async function closeLegalCaseAction(caseId: string, input: ReasonInput): Promise<ActionResult<null>> {
  return command((deps, actor) => done(closeLegalCase(deps, actor, caseId, input)));
}

export async function removeLegalCaseAction(caseId: string, input: ReasonInput): Promise<ActionResult<null>> {
  return command((deps, actor) => done(removeLegalCase(deps, actor, caseId, input)));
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
