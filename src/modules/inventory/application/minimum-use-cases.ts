import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { z } from "zod";
import { isBelowMinimum } from "../domain/stock";
import type {
  InventoryLookups,
  StockMinimumRepository,
  StockMinimumRow,
  WarehouseRepository,
} from "./inventory-ports";
import { stockMinimumSchema } from "./inventory-schemas";

export type MinimumDeps = {
  minimums: StockMinimumRepository;
  warehouses: WarehouseRepository;
  lookups: InventoryLookups;
  audit: AuditTrail;
};

export type StockMinimumView = StockMinimumRow & { below: boolean };

/**
 * Administration sets the least a warehouse should hold of a product, only where it wants the
 * alert (D58); empty or zero removes it.
 */
export async function setStockMinimum(deps: MinimumDeps, actor: Actor, input: unknown): Promise<void> {
  assertCan(actor, "inventory.manage");
  const data = validateInput(stockMinimumSchema, input);
  const [warehouse, activePresentation] = await Promise.all([
    deps.warehouses.findById(data.warehouseId),
    deps.lookups.isActivePresentation(data.presentationId),
  ]);
  if (!warehouse) throw new DomainError("NOT_FOUND", { entity: "warehouse", id: data.warehouseId });
  const minimum = data.minimum === "" ? null : Quantity.parse(data.minimum);
  const removing = minimum === null || minimum.isZero();
  if (!removing && !activePresentation) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { presentationId: ["Elige un producto activo."] },
    });
  }
  await deps.minimums.set(warehouse.id, data.presentationId, removing ? null : minimum, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.set_minimum",
    entityType: "warehouse",
    entityId: warehouse.id,
    payload: {
      name: warehouse.name,
      presentationId: data.presentationId,
      minimum: removing ? null : minimum.toDecimalString(),
    },
  });
}

/** Each minimum with what the warehouse holds now, and whether it is short. */
export async function listStockMinimums(
  deps: Pick<MinimumDeps, "minimums">,
  actor: Actor,
  input: unknown = {},
): Promise<StockMinimumView[]> {
  assertCan(actor, "inventory.view");
  const { warehouseId } = validateInput(
    z.object({ warehouseId: z.uuid().optional().catch(undefined) }),
    input,
  );
  const rows = await deps.minimums.list({ warehouseId });
  return rows.map((row) => ({
    ...row,
    below: isBelowMinimum(Quantity.parse(row.held), Quantity.parse(row.minimum)),
  }));
}
