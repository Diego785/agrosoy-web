import { and, asc, eq } from "drizzle-orm";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { isSeller } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { UserSummary } from "@/modules/identity/application/ports";
import type { InventoryLookups } from "../application/inventory-ports";

/**
 * Who can keep a warehouse or take product out of it: a keeper often also sells (meeting of 7
 * November 2026), and so may someone of another role (D72).
 */
const isCandidate = (user: UserSummary) =>
  user.active && (user.role === "warehouse_keeper" || isSeller(user));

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
        .orderBy(asc(presentations.code));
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
      return all.filter(isCandidate).map(({ id, name }) => ({ id, name }));
    },

    async isKeeperCandidate(userId) {
      const user = await users.findById(userId);
      return user !== undefined && isCandidate(user);
    },
  };
}
