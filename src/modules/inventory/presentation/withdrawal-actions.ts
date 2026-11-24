"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { CountReasonInput, WithdrawalInput } from "../application/inventory-schemas";
import { confirmWithdrawal, recordWithdrawal, voidWithdrawal } from "../application/withdrawal-use-cases";
import { withdrawalDeps } from "./inventory-deps";

// Withdrawals move stock every inventory page and note form shows.
const refresh = () => revalidatePath("/", "layout");

export async function recordWithdrawalAction(input: WithdrawalInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => recordWithdrawal(withdrawalDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function confirmWithdrawalAction(withdrawalId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => confirmWithdrawal(withdrawalDeps(tx), actor, withdrawalId));
    refresh();
    return null;
  });
}

export async function voidWithdrawalAction(
  withdrawalId: string,
  input: CountReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidWithdrawal(withdrawalDeps(tx), actor, withdrawalId, input));
    refresh();
    return null;
  });
}
