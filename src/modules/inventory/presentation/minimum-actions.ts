"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { StockMinimumInput } from "../application/inventory-schemas";
import { setStockMinimum } from "../application/minimum-use-cases";
import { minimumDeps } from "./inventory-deps";

export async function setStockMinimumAction(input: StockMinimumInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setStockMinimum(minimumDeps(tx), actor, input));
    // The stock page and the home page show what is below its minimum.
    revalidatePath("/", "layout");
    return null;
  });
}
