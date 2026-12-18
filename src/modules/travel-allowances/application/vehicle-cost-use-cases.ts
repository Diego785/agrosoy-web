import { z } from "zod";
import type { FileStore, StoredFile } from "@/modules/files/application/file-ports";
import { validPhoto } from "@/modules/files/application/photo-upload";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { optionalText } from "@/shared/domain/text";
import { vehicleCostSchema } from "./travel-schemas";
import type {
  ReportedVehicleCost,
  VehicleCost,
  VehicleCostRecord,
  VehicleCostRepository,
  VehicleRepository,
} from "./travel-ports";

/**
 * Vehicle costs Agrosoil pays outside the allowance (D68, amended 17 December): administration
 * records them here instead of adding them to a technician's report, and sees them beside the ones
 * that came in reports.
 */
export type VehicleCostDeps = {
  costs: VehicleCostRepository;
  vehicles: Pick<VehicleRepository, "list" | "findById">;
  files: FileStore;
  audit: AuditTrail;
  today: () => string;
};

/** Every vehicle cost, newest first: the ones recorded here and the ones in reports already sent. */
export type VehicleCostRow =
  ({ source: "direct" } & VehicleCost) | ({ source: "report" } & ReportedVehicleCost);

export async function listVehicleCosts(
  deps: Pick<VehicleCostDeps, "costs">,
  actor: Actor,
): Promise<VehicleCostRow[]> {
  assertCan(actor, "travel.manage");
  const [direct, reported] = await Promise.all([deps.costs.list(), deps.costs.fromReports()]);
  return [
    ...direct.map((cost) => ({ source: "direct" as const, ...cost })),
    ...reported.map((cost) => ({ source: "report" as const, ...cost })),
  ].toSorted((a, b) => b.costDate.localeCompare(a.costDate));
}

export async function getVehicleCost(
  deps: Pick<VehicleCostDeps, "costs">,
  actor: Actor,
  costId: unknown,
): Promise<VehicleCost> {
  assertCan(actor, "travel.manage");
  return findCost(deps.costs, costId);
}

/** The vehicles a cost can name: the active ones, and the one it already has. */
export async function vehicleCostFormOptions(
  deps: Pick<VehicleCostDeps, "vehicles">,
  actor: Actor,
  keepId: string | null = null,
): Promise<{ vehicles: { id: string; name: string }[] }> {
  assertCan(actor, "travel.manage");
  const all = await deps.vehicles.list();
  return {
    vehicles: all
      .filter((vehicle) => vehicle.isActive || vehicle.id === keepId)
      .map((vehicle) => ({
        id: vehicle.id,
        name: vehicle.personInCharge ? `${vehicle.name} (${vehicle.personInCharge.name})` : vehicle.name,
      })),
  };
}

export async function recordVehicleCost(
  deps: Omit<VehicleCostDeps, "files">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "travel.manage");
  const { record, vehicleName } = await validCost(deps, input);
  const created = await deps.costs.insert(record, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.record_vehicle_cost",
    entityType: "vehicle_cost",
    entityId: created.id,
    payload: { name: vehicleName, ...record },
  });
  return created;
}

export async function updateVehicleCost(
  deps: Omit<VehicleCostDeps, "files">,
  actor: Actor,
  costId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const existing = await findCost(deps.costs, costId);
  const { record, vehicleName } = await validCost(deps, input, existing);
  await deps.costs.update(existing.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.update_vehicle_cost",
    entityType: "vehicle_cost",
    entityId: existing.id,
    payload: { name: vehicleName, ...record, previousAmount: existing.amount },
  });
}

/** A cost recorded by mistake goes, with its photo; the change log keeps what it was. */
export async function removeVehicleCost(
  deps: Pick<VehicleCostDeps, "costs" | "files" | "audit">,
  actor: Actor,
  costId: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const cost = await findCost(deps.costs, costId);
  await deps.files.remove("vehicle_cost_receipt", cost.id);
  await deps.costs.delete(cost.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.remove_vehicle_cost",
    entityType: "vehicle_cost",
    entityId: cost.id,
    payload: {
      name: cost.vehicle.name,
      costDate: cost.costDate,
      category: cost.category,
      amount: cost.amount,
    },
  });
}

export async function vehicleCostReceiptFile(
  deps: Pick<VehicleCostDeps, "costs" | "files">,
  actor: Actor,
  costId: unknown,
): Promise<StoredFile> {
  const cost = await getVehicleCost(deps, actor, costId);
  const file = await deps.files.read("vehicle_cost_receipt", cost.id);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "stored_file", id: cost.id });
  return file;
}

/** A new photo of the invoice replaces the old. */
export async function attachVehicleCostReceipt(
  deps: Pick<VehicleCostDeps, "costs" | "files" | "audit">,
  actor: Actor,
  costId: unknown,
  photo: unknown,
): Promise<void> {
  const cost = await getVehicleCost(deps, actor, costId);
  const { replaced } = await deps.files.replace("vehicle_cost_receipt", cost.id, validPhoto(photo), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.attach_vehicle_cost_receipt",
    entityType: "vehicle_cost",
    entityId: cost.id,
    payload: { name: cost.vehicle.name, replaced },
  });
}

export async function removeVehicleCostReceipt(
  deps: Pick<VehicleCostDeps, "costs" | "files" | "audit">,
  actor: Actor,
  costId: unknown,
): Promise<void> {
  const cost = await getVehicleCost(deps, actor, costId);
  if (!(await deps.files.remove("vehicle_cost_receipt", cost.id))) return;
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.remove_vehicle_cost_receipt",
    entityType: "vehicle_cost",
    entityId: cost.id,
    payload: { name: cost.vehicle.name },
  });
}

async function findCost(costs: VehicleCostRepository, costId: unknown): Promise<VehicleCost> {
  const id = validateInput(z.uuid(), costId);
  const cost = await costs.findById(id);
  if (!cost) throw new DomainError("NOT_FOUND", { entity: "vehicle_cost", id });
  return cost;
}

async function validCost(
  deps: Pick<VehicleCostDeps, "vehicles" | "today">,
  input: unknown,
  existing?: VehicleCost,
): Promise<{ record: VehicleCostRecord; vehicleName: string }> {
  const values = validateInput(vehicleCostSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const vehicle = await deps.vehicles.findById(values.vehicleId);
  // A vehicle deactivated since keeps the costs it already had.
  if (!vehicle || (!vehicle.isActive && vehicle.id !== existing?.vehicle.id))
    fieldErrors.vehicleId = ["Elige un vehículo activo."];
  if (values.costDate > deps.today()) fieldErrors.costDate = ["La fecha no puede ser posterior a hoy."];
  if (Object.keys(fieldErrors).length > 0 || !vehicle)
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  return {
    record: {
      vehicleId: vehicle.id,
      costDate: values.costDate,
      category: values.category,
      amount: Money.parse(values.amount, "BOB").toDecimalString(),
      controlCode: optionalText(values.controlCode) ?? null,
      description: optionalText(values.description) ?? null,
    },
    vehicleName: vehicle.name,
  };
}
