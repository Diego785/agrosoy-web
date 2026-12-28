import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { cleanText, normalizeForComparison } from "@/shared/domain/text";
import { vehicleSchema } from "./travel-schemas";
import type { TravelLookups, Vehicle, VehicleRecord, VehicleRepository } from "./travel-ports";

export type VehicleDeps = {
  vehicles: VehicleRepository;
  lookups: Pick<TravelLookups, "activeUsers" | "isActiveUser">;
  audit: AuditTrail;
};

export async function listVehicles(deps: Pick<VehicleDeps, "vehicles">, actor: Actor): Promise<Vehicle[]> {
  assertCan(actor, "travel.manage");
  return deps.vehicles.list();
}

export async function getVehicle(
  deps: Pick<VehicleDeps, "vehicles">,
  actor: Actor,
  vehicleId: unknown,
): Promise<Vehicle> {
  assertCan(actor, "travel.manage");
  return findVehicle(deps.vehicles, vehicleId);
}

/** Who can be in charge: any active user, and whoever already is, even if deactivated since. */
export async function vehicleFormOptions(
  deps: Pick<VehicleDeps, "lookups">,
  actor: Actor,
  keep: Pick<Vehicle, "personInCharge"> | null = null,
): Promise<{ people: { id: string; name: string }[] }> {
  assertCan(actor, "travel.manage");
  const people = await deps.lookups.activeUsers();
  if (keep?.personInCharge && !people.some((person) => person.id === keep.personInCharge?.id)) {
    people.push(keep.personInCharge);
  }
  return { people };
}

/**
 * The vehicles an expense can name: the active ones, and the one it already has. The report's
 * technician's own vehicle comes first, as the one they usually mean, also when administration is
 * the one adding the expense.
 */
export async function expenseVehicleOptions(
  deps: Pick<VehicleDeps, "vehicles">,
  actor: Actor,
  keepId: string | null = null,
  technicianId: string = actor.id,
): Promise<{ id: string; name: string }[]> {
  if (!can(actor, "travel.manage")) assertCan(actor, "travel.report");
  const all = await deps.vehicles.list();
  const ownFirst = (vehicle: (typeof all)[number]) => Number(vehicle.personInCharge?.id === technicianId);
  return all
    .filter((vehicle) => vehicle.isActive || vehicle.id === keepId)
    .toSorted((a, b) => ownFirst(b) - ownFirst(a))
    .map((vehicle) => ({
      id: vehicle.id,
      name: vehicle.personInCharge ? `${vehicle.name} (${vehicle.personInCharge.name})` : vehicle.name,
    }));
}

export async function createVehicle(
  deps: VehicleDeps,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "travel.manage");
  const record = await validVehicle(deps.lookups, input);
  const created = await deps.vehicles.insert(record);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.create_vehicle",
    entityType: "vehicle",
    entityId: created.id,
    payload: { name: record.name, personInChargeId: record.personInChargeId },
  });
  return created;
}

export async function updateVehicle(
  deps: VehicleDeps,
  actor: Actor,
  vehicleId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const existing = await findVehicle(deps.vehicles, vehicleId);
  const record = await validVehicle(deps.lookups, input, existing);
  await deps.vehicles.update(existing.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.update_vehicle",
    entityType: "vehicle",
    entityId: existing.id,
    payload: { name: record.name, previousName: existing.name, personInChargeId: record.personInChargeId },
  });
}

/** Deactivated vehicles stop being offered; their costs stay in the reports. */
export async function setVehicleActive(
  deps: Pick<VehicleDeps, "vehicles" | "audit">,
  actor: Actor,
  vehicleId: unknown,
  active: boolean,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const vehicle = await findVehicle(deps.vehicles, vehicleId);
  if (vehicle.isActive === active) return;
  await deps.vehicles.setActive(vehicle.id, active);
  await deps.audit.record({
    actorId: actor.id,
    action: active ? "travel.reactivate_vehicle" : "travel.deactivate_vehicle",
    entityType: "vehicle",
    entityId: vehicle.id,
    payload: { name: vehicle.name },
  });
}

async function findVehicle(vehicles: VehicleRepository, vehicleId: unknown): Promise<Vehicle> {
  const id = validateInput(z.uuid(), vehicleId);
  const vehicle = await vehicles.findById(id);
  if (!vehicle) throw new DomainError("NOT_FOUND", { entity: "vehicle", id });
  return vehicle;
}

async function validVehicle(
  lookups: VehicleDeps["lookups"],
  input: unknown,
  existing?: Vehicle,
): Promise<VehicleRecord> {
  const values = validateInput(vehicleSchema, input);
  const personInChargeId = values.personInChargeId || null;
  if (
    personInChargeId &&
    personInChargeId !== existing?.personInCharge?.id &&
    !(await lookups.isActiveUser(personInChargeId))
  ) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { personInChargeId: ["Elige un usuario activo."] },
    });
  }
  const name = cleanText(values.name);
  return { name, comparisonName: normalizeForComparison(name), personInChargeId };
}
