import { and, asc, eq, sql } from "drizzle-orm";
import { zones } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { MonthlyLimitStore, TravelLookups } from "../application/travel-ports";
import { DEFAULT_MONTHLY_LIMIT } from "../domain/expense-report";
import { travelMonthlyLimits } from "./travel.tables";

// Deactivated users are banned (identity module).
const active = sql`not coalesce(${users.banned}, false)`;

export function drizzleTravelLookups(executor: DbExecutor): TravelLookups {
  return {
    async technicians() {
      return executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.role, "sales_technician"), active))
        .orderBy(asc(users.name));
    },

    async isTechnician(userId) {
      const [row] = await executor
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, userId), eq(users.role, "sales_technician"), active));
      return row !== undefined;
    },

    async profile(userId) {
      const [row] = await executor
        .select({ position: users.position, workZone: zones.name })
        .from(users)
        .leftJoin(zones, eq(zones.id, users.workZoneId))
        .where(eq(users.id, userId));
      return { position: row?.position ?? null, workZone: row?.workZone ?? null };
    },

    async activeUsers() {
      return executor
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(active)
        .orderBy(asc(users.name));
    },

    async isActiveUser(userId) {
      const [row] = await executor
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, userId), active));
      return row !== undefined;
    },
  };
}

export function drizzleMonthlyLimitStore(executor: DbExecutor): MonthlyLimitStore {
  return {
    async limitOf(technicianId) {
      const [row] = await executor
        .select({ amount: travelMonthlyLimits.amount })
        .from(travelMonthlyLimits)
        .where(eq(travelMonthlyLimits.technicianId, technicianId));
      return row?.amount ?? DEFAULT_MONTHLY_LIMIT;
    },

    async list() {
      return executor
        .select({ technicianId: travelMonthlyLimits.technicianId, amount: travelMonthlyLimits.amount })
        .from(travelMonthlyLimits);
    },

    async set(technicianId, amount, updatedBy) {
      await executor
        .insert(travelMonthlyLimits)
        .values({ technicianId, amount, updatedBy })
        .onConflictDoUpdate({
          target: travelMonthlyLimits.technicianId,
          set: { amount, updatedBy, updatedAt: new Date() },
        });
    },
  };
}
