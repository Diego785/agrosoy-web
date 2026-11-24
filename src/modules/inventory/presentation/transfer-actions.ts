"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { CountReasonInput, ReceiptInput, TransferInput } from "../application/inventory-schemas";
import { receiveTransfer, shipTransfer, voidTransfer } from "../application/transfer-use-cases";
import { transferDeps } from "./inventory-deps";

// Transfers move stock every inventory page and note form shows.
const refresh = () => revalidatePath("/", "layout");

export async function shipTransferAction(input: TransferInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => shipTransfer(transferDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function receiveTransferAction(
  transferId: string,
  input: ReceiptInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => receiveTransfer(transferDeps(tx), actor, transferId, input));
    refresh();
    return null;
  });
}

export async function voidTransferAction(
  transferId: string,
  input: CountReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidTransfer(transferDeps(tx), actor, transferId, input));
    refresh();
    return null;
  });
}
