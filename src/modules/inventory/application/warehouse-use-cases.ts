import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { warehouseRecord, type WarehouseRecord } from "../domain/warehouse";
import type {
  InventoryLookups,
  KeeperCandidate,
  StockLedger,
  Warehouse,
  WarehouseRepository,
} from "./inventory-ports";
import { warehouseSchema } from "./inventory-schemas";

export type WarehouseDeps = {
  warehouses: WarehouseRepository;
  lookups: InventoryLookups;
  stock: StockLedger;
  audit: AuditTrail;
};

/** Every warehouse, deactivated ones last; every role sees them, as they see the stock (proposal, M1). */
export async function listWarehouses(
  deps: Pick<WarehouseDeps, "warehouses">,
  actor: Actor,
): Promise<Warehouse[]> {
  assertCan(actor, "inventory.view");
  return deps.warehouses.list();
}

export async function getWarehouse(
  deps: Pick<WarehouseDeps, "warehouses">,
  actor: Actor,
  warehouseId: unknown,
): Promise<Warehouse> {
  assertCan(actor, "inventory.manage");
  return findWarehouse(deps.warehouses, warehouseId);
}

/**
 * Active zones and the people who can keep a warehouse, for its form. When editing, the warehouse's
 * own zone and keeper are offered even if they were deactivated since, so saving keeps them.
 */
export async function warehouseFormOptions(
  deps: Pick<WarehouseDeps, "lookups">,
  actor: Actor,
  keep: Pick<Warehouse, "zone" | "keeper"> | null = null,
): Promise<{ zones: { id: string; name: string }[]; keepers: KeeperCandidate[] }> {
  assertCan(actor, "inventory.manage");
  const [zones, keepers] = await Promise.all([deps.lookups.activeZones(), deps.lookups.keeperCandidates()]);
  if (keep?.zone && !zones.some((zone) => zone.id === keep.zone?.id)) zones.push(keep.zone);
  if (keep?.keeper && !keepers.some((keeper) => keeper.id === keep.keeper?.id)) keepers.push(keep.keeper);
  return { zones, keepers };
}

export async function createWarehouse(
  deps: WarehouseDeps,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "inventory.manage");
  const record = await validWarehouse(deps.lookups, input);
  const created = await deps.warehouses.insert(record);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.create_warehouse",
    entityType: "warehouse",
    entityId: created.id,
    payload: { name: record.name, zoneId: record.zoneId, keeperId: record.keeperId },
  });
  return created;
}

export async function updateWarehouse(
  deps: WarehouseDeps,
  actor: Actor,
  warehouseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const existing = await findWarehouse(deps.warehouses, warehouseId);
  const record = await validWarehouse(deps.lookups, input, existing);
  await deps.warehouses.update(existing.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.update_warehouse",
    entityType: "warehouse",
    entityId: existing.id,
    payload: {
      name: record.name,
      previousName: existing.name,
      zoneId: record.zoneId,
      keeperId: record.keeperId,
    },
  });
}

/**
 * Warehouses are deactivated, never deleted: they stop being offered, and their history stays. One
 * that still holds stock is emptied first, so no product is left where nobody can move it.
 */
export async function setWarehouseActive(
  deps: Pick<WarehouseDeps, "warehouses" | "stock" | "audit">,
  actor: Actor,
  warehouseId: unknown,
  active: boolean,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const warehouse = await findWarehouse(deps.warehouses, warehouseId);
  if (warehouse.isActive === active) return;
  if (!active && (await deps.stock.warehouseHasStock(warehouse.id))) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: {
        root: ["Todavía tiene stock: pásalo a otro almacén o ajústalo con un conteo antes de desactivarlo."],
      },
    });
  }
  await deps.warehouses.setActive(warehouse.id, active);
  await deps.audit.record({
    actorId: actor.id,
    action: active ? "inventory.reactivate_warehouse" : "inventory.deactivate_warehouse",
    entityType: "warehouse",
    entityId: warehouse.id,
    payload: { name: warehouse.name },
  });
}

async function findWarehouse(warehouses: WarehouseRepository, warehouseId: unknown): Promise<Warehouse> {
  const id = validateInput(z.uuid(), warehouseId);
  const warehouse = await warehouses.findById(id);
  if (!warehouse) throw new DomainError("NOT_FOUND", { entity: "warehouse", id });
  return warehouse;
}

/** A new zone or keeper must be active; one the warehouse already had may stay after being deactivated. */
async function validWarehouse(
  lookups: InventoryLookups,
  input: unknown,
  existing?: Warehouse,
): Promise<WarehouseRecord> {
  const record = warehouseRecord(validateInput(warehouseSchema, input));
  const fieldErrors: Record<string, string[]> = {};
  if (record.zoneId && record.zoneId !== existing?.zone?.id && !(await lookups.isActiveZone(record.zoneId))) {
    fieldErrors.zoneId = ["Elige una zona activa."];
  }
  if (
    record.keeperId &&
    record.keeperId !== existing?.keeper?.id &&
    !(await lookups.isKeeperCandidate(record.keeperId))
  ) {
    fieldErrors.keeperId = ["Elige un encargado o técnico activo."];
  }
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  return record;
}
