"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import {
  approveCount,
  cancelCount,
  openCount,
  removeCountLine,
  reopenCount,
  saveCountLine,
  submitCount,
} from "../application/count-use-cases";
import type { CountLineInput, CountReasonInput, OpenCountInput } from "../application/inventory-schemas";
import { countDeps } from "./inventory-deps";

// An approved count changes the stock every inventory page shows.
const refresh = () => revalidatePath("/", "layout");

export async function openCountAction(input: OpenCountInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => openCount(countDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function saveCountLineAction(
  countId: string,
  input: CountLineInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => saveCountLine(countDeps(tx), actor, countId, input));
    refresh();
    return null;
  });
}

export async function removeCountLineAction(countId: string, lineId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => removeCountLine(countDeps(tx), actor, countId, lineId));
    refresh();
    return null;
  });
}

export async function submitCountAction(countId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => submitCount(countDeps(tx), actor, countId));
    refresh();
    return null;
  });
}

export async function reopenCountAction(countId: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => reopenCount(countDeps(tx), actor, countId));
    refresh();
    return null;
  });
}

export async function approveCountAction(
  countId: string,
  input: CountReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => approveCount(countDeps(tx), actor, countId, input));
    refresh();
    return null;
  });
}

export async function cancelCountAction(
  countId: string,
  input: CountReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => cancelCount(countDeps(tx), actor, countId, input));
    refresh();
    return null;
  });
}
