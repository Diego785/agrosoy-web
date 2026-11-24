"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import { setInventoryStart, type InventoryStartInput } from "../application/inventory-settings";
import { inventorySettingsDeps } from "./inventory-deps";

export async function setInventoryStartAction(input: InventoryStartInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setInventoryStart(inventorySettingsDeps(tx), actor, input));
    // Notes check the day when they are confirmed.
    revalidatePath("/", "layout");
    return null;
  });
}
