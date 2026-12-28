import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import {
  expenseReports,
  travelExpenses,
  travelMonthlyLimits,
  vehicleCosts,
  vehicles,
} from "@/modules/travel-allowances/infrastructure/travel.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { TravelReportReader } from "../application/travel-report-ports";

const technician = alias(users, "technician");
const person = alias(users, "person_in_charge");

export function drizzleTravelReportReader(executor: DbExecutor): TravelReportReader {
  return {
    async expenses(filter) {
      const rows = await executor
        .select({
          technicianId: technician.id,
          technicianName: technician.name,
          expenseDate: travelExpenses.expenseDate,
          category: travelExpenses.category,
          amount: travelExpenses.amount,
          paidBy: travelExpenses.paidBy,
          vehicleId: vehicles.id,
          vehicleName: vehicles.name,
          personName: person.name,
        })
        .from(travelExpenses)
        .innerJoin(expenseReports, eq(expenseReports.id, travelExpenses.reportId))
        .innerJoin(technician, eq(technician.id, expenseReports.technicianId))
        .leftJoin(vehicles, eq(vehicles.id, travelExpenses.vehicleId))
        .leftJoin(person, eq(person.id, vehicles.personInChargeId))
        .where(
          and(
            ne(expenseReports.status, "draft"),
            filter.technicianId ? eq(expenseReports.technicianId, filter.technicianId) : undefined,
            filter.from ? gte(travelExpenses.expenseDate, filter.from) : undefined,
            filter.to ? lte(travelExpenses.expenseDate, filter.to) : undefined,
            filter.vehicleCostsOnly
              ? inArray(travelExpenses.category, ["vehicle_repairs", "vehicle_accessories"])
              : undefined,
          ),
        )
        .orderBy(asc(travelExpenses.expenseDate));
      return rows.map((row) => ({
        technician: { id: row.technicianId, name: row.technicianName },
        expenseDate: row.expenseDate,
        category: row.category,
        amount: row.amount,
        paidBy: row.paidBy,
        vehicle: row.vehicleId
          ? { id: row.vehicleId, name: row.vehicleName ?? "", personInCharge: row.personName }
          : null,
      }));
    },

    async vehicleCosts(filter) {
      const rows = await executor
        .select({
          costDate: vehicleCosts.costDate,
          category: vehicleCosts.category,
          amount: vehicleCosts.amount,
          vehicleId: vehicles.id,
          vehicleName: vehicles.name,
          personName: person.name,
        })
        .from(vehicleCosts)
        .innerJoin(vehicles, eq(vehicles.id, vehicleCosts.vehicleId))
        .leftJoin(person, eq(person.id, vehicles.personInChargeId))
        .where(
          and(
            filter.from ? gte(vehicleCosts.costDate, filter.from) : undefined,
            filter.to ? lte(vehicleCosts.costDate, filter.to) : undefined,
          ),
        )
        .orderBy(asc(vehicleCosts.costDate));
      return rows.map((row) => ({
        costDate: row.costDate,
        category: row.category,
        amount: row.amount,
        vehicle: { id: row.vehicleId, name: row.vehicleName, personInCharge: row.personName },
      }));
    },

    async monthlyLimits() {
      return executor
        .select({ technicianId: travelMonthlyLimits.technicianId, amount: travelMonthlyLimits.amount })
        .from(travelMonthlyLimits);
    },
  };
}
