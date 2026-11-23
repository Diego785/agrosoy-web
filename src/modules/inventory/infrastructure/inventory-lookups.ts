import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { InventoryLookups } from "../application/inventory-ports";

/** A keeper often also sells, so technicians can keep a warehouse too (meeting of 7 November 2026). */
const KEEPER_ROLES: readonly Role[] = ["warehouse_keeper", "sales_technician"];

/** Reads zones and users through their modules' repositories instead of their tables. */
export function inventoryLookups(executor: DbExecutor): InventoryLookups {
  const zones = drizzleZoneRepository(executor);
  const users = drizzleUserDirectory(executor);
  return {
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
