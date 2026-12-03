"use server";

import { revalidatePath } from "next/cache";
import { photoFromForm } from "@/modules/files/presentation/photo-response";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type {
  ChargeInput,
  DailyRateInput,
  DiscountInput,
  InterestDecisionInput,
  InterestSettingsInput,
  NextReceiptNumberInput,
  OpeningBalanceInput,
  PaymentInput,
  VoidReasonInput,
} from "../application/collection-schemas";
import {
  recordCharge,
  recordDiscount,
  recordPayment,
  setDailyRate,
  setNextReceiptNumber,
  voidCharge,
  voidPayment,
} from "../application/collection-use-cases";
import { chargeInterest, updateInterestSettings, waiveInterest } from "../application/late-interest";
import { setFollowOfficialRate } from "../application/official-rate";
import { attachPaymentProof, removePaymentProof } from "../application/payment-proof";
import { recordOpeningBalance, voidOpeningBalance } from "../application/opening-balances";
import { collectionDeps, lateInterestDeps, paymentProofDeps } from "./collection-deps";
import { INTEREST_PATH, PAYMENTS_PATH, paymentPath } from "./collection-routes";

// Payments and charges change balances shown on notes, customers and statements.
const refresh = () => revalidatePath("/", "layout");

export async function recordPaymentAction(
  input: PaymentInput,
): Promise<ActionResult<{ id: string; receiptNumber: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const recorded = await withTransaction((tx) => recordPayment(collectionDeps(tx), actor, input));
    refresh();
    return recorded;
  });
}

export async function voidPaymentAction(
  paymentId: string,
  input: VoidReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidPayment(collectionDeps(tx), actor, paymentId, input));
    refresh();
    return null;
  });
}

export async function recordChargeAction(input: ChargeInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const recorded = await withTransaction((tx) => recordCharge(collectionDeps(tx), actor, input));
    refresh();
    return recorded;
  });
}

/** A discount on what a customer owes (D49); voided like any charge. */
export async function recordDiscountAction(
  input: DiscountInput,
): Promise<ActionResult<{ id: string; usdAmount: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const recorded = await withTransaction((tx) => recordDiscount(collectionDeps(tx), actor, input));
    refresh();
    return recorded;
  });
}

export async function voidChargeAction(
  chargeId: string,
  input: VoidReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidCharge(collectionDeps(tx), actor, chargeId, input));
    refresh();
    return null;
  });
}

export async function recordOpeningBalanceAction(
  input: OpeningBalanceInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const recorded = await withTransaction((tx) => recordOpeningBalance(collectionDeps(tx), actor, input));
    refresh();
    return recorded;
  });
}

export async function voidOpeningBalanceAction(
  openingBalanceId: string,
  input: VoidReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidOpeningBalance(collectionDeps(tx), actor, openingBalanceId, input));
    refresh();
    return null;
  });
}

export async function setNextReceiptNumberAction(input: NextReceiptNumberInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setNextReceiptNumber(collectionDeps(tx), actor, input));
    revalidatePath(PAYMENTS_PATH, "layout");
    return null;
  });
}

export async function setDailyRateAction(
  input: DailyRateInput,
): Promise<ActionResult<{ stoppedFollowing: boolean }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => setDailyRate(collectionDeps(tx), actor, input));
    revalidatePath(PAYMENTS_PATH);
    return result;
  });
}

export async function setFollowOfficialRateAction(input: { enabled: boolean }): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setFollowOfficialRate(collectionDeps(tx), actor, input));
    revalidatePath(PAYMENTS_PATH);
    return null;
  });
}

export async function updateInterestSettingsAction(
  input: InterestSettingsInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateInterestSettings(lateInterestDeps(tx), actor, input));
    revalidatePath(INTEREST_PATH);
    return null;
  });
}

export async function chargeInterestAction(
  input: InterestDecisionInput,
): Promise<ActionResult<{ charged: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => chargeInterest(lateInterestDeps(tx), actor, input));
    refresh();
    return result;
  });
}

export async function waiveInterestAction(
  input: InterestDecisionInput,
): Promise<ActionResult<{ waived: number }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await withTransaction((tx) => waiveInterest(lateInterestDeps(tx), actor, input));
    revalidatePath(INTEREST_PATH);
    revalidatePath("/");
    return result;
  });
}

export async function attachPaymentProofAction(
  paymentId: string,
  data: FormData,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    const photo = await photoFromForm(data);
    await withTransaction((tx) => attachPaymentProof(paymentProofDeps(tx), actor, paymentId, photo));
    revalidatePath(paymentPath(paymentId));
    return null;
  });
}

export async function removePaymentProofAction(paymentId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => removePaymentProof(paymentProofDeps(tx), actor, paymentId));
    revalidatePath(paymentPath(paymentId));
    return null;
  });
}
