import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { storedFiles } from "@/modules/files/infrastructure/files.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { VehicleCost, VehicleCostRepository } from "../application/travel-ports";
import { isVehicleCost, VEHICLE_COST_CATEGORIES } from "../domain/expense-report";
import { expenseReports, travelExpenses, vehicleCosts, vehicles } from "./travel.tables";

const backPhoto = alias(storedFiles, "back_photo");

export function drizzleVehicleCostRepository(executor: DbExecutor): VehicleCostRepository {
  const select = () =>
    executor
      .select({
        id: vehicleCosts.id,
        costDate: vehicleCosts.costDate,
        category: vehicleCosts.category,
        amount: vehicleCosts.amount,
        vehicle: { id: vehicles.id, name: vehicles.name },
        controlCode: vehicleCosts.controlCode,
        description: vehicleCosts.description,
        receiptId: storedFiles.id,
        receiptBackId: backPhoto.id,
        recordedAt: vehicleCosts.createdAt,
        recordedByName: users.name,
      })
      .from(vehicleCosts)
      .innerJoin(vehicles, eq(vehicles.id, vehicleCosts.vehicleId))
      .leftJoin(users, eq(users.id, vehicleCosts.recordedBy))
      .leftJoin(
        storedFiles,
        and(eq(storedFiles.kind, "vehicle_cost_receipt"), eq(storedFiles.ownerId, vehicleCosts.id)),
      )
      .leftJoin(
        backPhoto,
        and(eq(backPhoto.kind, "vehicle_cost_receipt_back"), eq(backPhoto.ownerId, vehicleCosts.id)),
      );
  type Row = Awaited<ReturnType<typeof select>>[number];
  const view = ({ recordedAt, recordedByName, ...row }: Row): VehicleCost => ({
    ...row,
    recorded: { at: recordedAt, byName: recordedByName },
  });

  return {
    async list() {
      const rows = await select().orderBy(desc(vehicleCosts.costDate), desc(vehicleCosts.createdAt));
      return rows.map(view);
    },

    async fromReports() {
      const rows = await executor
        .select({
          expenseId: travelExpenses.id,
          reportId: expenseReports.id,
          technicianName: users.name,
          costDate: travelExpenses.expenseDate,
          category: travelExpenses.category,
          amount: travelExpenses.amount,
          paidBy: travelExpenses.paidBy,
          vehicle: { id: vehicles.id, name: vehicles.name },
          controlCode: travelExpenses.controlCode,
          description: travelExpenses.description,
        })
        .from(travelExpenses)
        .innerJoin(expenseReports, eq(expenseReports.id, travelExpenses.reportId))
        .innerJoin(users, eq(users.id, expenseReports.technicianId))
        .innerJoin(vehicles, eq(vehicles.id, travelExpenses.vehicleId))
        .where(
          and(inArray(travelExpenses.category, VEHICLE_COST_CATEGORIES), ne(expenseReports.status, "draft")),
        )
        .orderBy(desc(travelExpenses.expenseDate), desc(travelExpenses.createdAt));
      return rows.flatMap(({ category, ...row }) => (isVehicleCost(category) ? [{ ...row, category }] : []));
    },

    async findById(id) {
      const [row] = await select().where(eq(vehicleCosts.id, id));
      return row && view(row);
    },

    async insert(record, recordedBy) {
      const [row] = await executor
        .insert(vehicleCosts)
        .values({ ...record, recordedBy })
        .returning({ id: vehicleCosts.id });
      if (!row) throw new Error("Insert returned no vehicle cost");
      return row;
    },

    async update(id, record) {
      const updated = await executor
        .update(vehicleCosts)
        .set(record)
        .where(eq(vehicleCosts.id, id))
        .returning({ id: vehicleCosts.id });
      if (updated.length === 0) throw new DomainError("NOT_FOUND", { entity: "vehicle_cost", id });
    },

    async delete(id) {
      await executor.delete(vehicleCosts).where(eq(vehicleCosts.id, id));
    },
  };
}
