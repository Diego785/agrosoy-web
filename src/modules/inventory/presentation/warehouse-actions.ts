"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { withTransaction } from "@/shared/infrastructure/db/client";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import type { WarehouseInput } from "../application/inventory-schemas";
import { createWarehouse, setWarehouseActive, updateWarehouse } from "../application/warehouse-use-cases";
import { warehouseDeps } from "./inventory-deps";

// Every form that offers a warehouse changes with it.
const refresh = () => revalidatePath("/", "layout");

export async function createWarehouseAction(input: WarehouseInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireActor();
    const created = await withTransaction((tx) => createWarehouse(warehouseDeps(tx), actor, input));
    refresh();
    return created;
  });
}

export async function updateWarehouseAction(
  warehouseId: string,
  input: WarehouseInput,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => updateWarehouse(warehouseDeps(tx), actor, warehouseId, input));
    refresh();
    return null;
  });
}

export async function setWarehouseActiveAction(
  warehouseId: string,
  active: boolean,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const actor = await requireActor();
    await withTransaction((tx) => setWarehouseActive(warehouseDeps(tx), actor, warehouseId, active));
    refresh();
    return null;
  });
}
