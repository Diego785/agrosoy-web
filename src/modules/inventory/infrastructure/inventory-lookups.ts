import { and, asc, eq } from "drizzle-orm";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { InventoryLookups } from "../application/inventory-ports";

/** A keeper often also sells, so technicians can keep a warehouse too (meeting of 7 November 2026). */
const KEEPER_ROLES: readonly Role[] = ["warehouse_keeper", "sales_technician"];

/**
 * Reads zones and users through their modules' repositories, and the catalog's presentations, which
 * counts and purchases choose from.
 */
export function inventoryLookups(executor: DbExecutor): InventoryLookups {
  const zones = drizzleZoneRepository(executor);
  const users = drizzleUserDirectory(executor);
  const active = and(eq(presentations.isActive, true), eq(products.isActive, true));
  return {
    presentationOptions() {
      return executor
        .select({
          id: presentations.id,
          code: presentations.code,
          productName: products.name,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
        })
        .from(presentations)
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(active)
        .orderBy(asc(products.comparisonName), asc(presentations.content));
    },

    async isActivePresentation(id) {
      const [row] = await executor
        .select({ id: presentations.id })
        .from(presentations)
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(and(eq(presentations.id, id), active));
      return row !== undefined;
    },

    activeZones: () => zones.list(),
    isActiveZone: (id) => zones.exists(id),

    async keeperCandidates() {
      const all = await users.list();
      return all
        .filter((user) => user.active && KEEPER_ROLES.includes(user.role))
        .map(({ id, name }) => ({ id, name }));
    },

    async isKeeperCandidate(userId) {
      const user = await users.findById(userId);
      return user?.active === true && KEEPER_ROLES.includes(user.role);
    },
  };
}
