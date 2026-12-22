"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { LotExpiryInput } from "../application/inventory-schemas";
import { correctLotExpiry } from "../application/lot-use-cases";
import { lotDeps } from "./inventory-deps";

export async function correctLotExpiryAction(input: LotExpiryInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => correctLotExpiry(lotDeps(tx), actor, input));
    // The home page, the notes and the reports show the lot's expiry too.
    revalidatePath("/", "layout");
    return null;
  });
}
