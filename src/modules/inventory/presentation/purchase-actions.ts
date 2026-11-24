"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { CountReasonInput, PurchaseInput, SupplierInput } from "../application/inventory-schemas";
import {
  createSupplier,
  recordPurchase,
  setSupplierActive,
  updateSupplier,
  voidPurchase,
} from "../application/purchase-use-cases";
import { purchaseDeps } from "./inventory-deps";

// Purchases bring stock in, which every inventory page and note form shows.
const refresh = () => revalidatePath("/", "layout");

export async function createSupplierAction(input: SupplierInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => createSupplier(purchaseDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function updateSupplierAction(
  supplierId: string,
  input: SupplierInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateSupplier(purchaseDeps(tx), actor, supplierId, input));
    refresh();
    return null;
  });
}

export async function setSupplierActiveAction(
  supplierId: string,
  active: boolean,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setSupplierActive(purchaseDeps(tx), actor, supplierId, active));
    refresh();
    return null;
  });
}

export async function recordPurchaseAction(input: PurchaseInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => recordPurchase(purchaseDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function voidPurchaseAction(
  purchaseId: string,
  input: CountReasonInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => voidPurchase(purchaseDeps(tx), actor, purchaseId, input));
    refresh();
    return null;
  });
}
