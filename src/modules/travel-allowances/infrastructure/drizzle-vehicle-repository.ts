import { asc, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { Vehicle, VehicleRepository } from "../application/travel-ports";
import { VEHICLE_NAME_KEY, vehicles } from "./travel.tables";

function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  return write().catch((error: unknown) => {
    if (violatedUniqueConstraint(error) === VEHICLE_NAME_KEY) {
      throw new DomainError("DUPLICATE", { field: "name" });
    }
    throw error;
  });
}

const person = alias(users, "person_in_charge");

export function drizzleVehicleRepository(executor: DbExecutor): VehicleRepository {
  const select = () =>
    executor
      .select({
        id: vehicles.id,
        name: vehicles.name,
        isActive: vehicles.isActive,
        personId: person.id,
        personName: person.name,
        // Deactivated users are banned (identity module).
        personActive: sql<boolean>`not coalesce(${person.banned}, false)`,
      })
      .from(vehicles)
      .leftJoin(person, eq(person.id, vehicles.personInChargeId));
  type Row = Awaited<ReturnType<typeof select>>[number];
  const view = (row: Row): Vehicle => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    personInCharge: row.personId
      ? { id: row.personId, name: row.personName ?? "", isActive: row.personActive }
      : null,
  });

  return {
    async list() {
      const rows = await select().orderBy(desc(vehicles.isActive), asc(vehicles.comparisonName));
      return rows.map(view);
    },

    async findById(id) {
      const [row] = await select().where(eq(vehicles.id, id));
      return row && view(row);
    },

    async insert(record) {
      const [row] = await uniqueName(() =>
        executor.insert(vehicles).values(record).returning({ id: vehicles.id }),
      );
      if (!row) throw new Error("Insert returned no vehicle");
      return row;
    },

    async update(id, record) {
      const updated = await uniqueName(() =>
        executor.update(vehicles).set(record).where(eq(vehicles.id, id)).returning({ id: vehicles.id }),
      );
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "vehicle", id });
    },

    async setActive(id, active) {
      const updated = await executor
        .update(vehicles)
        .set({ isActive: active })
        .where(eq(vehicles.id, id))
        .returning({ id: vehicles.id });
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "vehicle", id });
    },
  };
}
