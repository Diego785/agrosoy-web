import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { testDb } from "@test/test-database";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { identityTechnicianLookup } from "@/modules/customers/infrastructure/identity-technician-lookup";
import { inventoryLookups } from "@/modules/inventory/infrastructure/inventory-lookups";
import { drizzleReportReader } from "@/modules/reporting/infrastructure/drizzle-report-reader";
import { drizzleTravelLookups } from "@/modules/travel-allowances/infrastructure/drizzle-travel-lookups";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { createUser, getUser, setUserActive, updateUser } from "../application/user-use-cases";
import { drizzleUserDirectory } from "./drizzle-user-directory";
import { randomPasswordGenerator } from "./random-password-generator";

const admin = actorWithRole("admin");
const deps = () => ({
  users: drizzleUserDirectory(testDb),
  passwords: randomPasswordGenerator,
  audit: drizzleAuditTrail(testDb),
  zones: drizzleZoneRepository(testDb),
});

/** Whether the person is offered as a technician in each part of the system. */
async function offered(id: string) {
  const has = (people: { id: string }[]) => people.some((person) => person.id === id);
  const technicians = identityTechnicianLookup(testDb);
  const inventory = inventoryLookups(testDb);
  return {
    customers: has(await technicians.listActive()) && (await technicians.isActiveTechnician(id)),
    withdrawals: has(await inventory.keeperCandidates()) && (await inventory.isKeeperCandidate(id)),
    reports: has(await drizzleReportReader(testDb).technicians()),
    travel: has(await drizzleTravelLookups(testDb).technicians()),
  };
}

describe("someone of another role who also sells (D72)", () => {
  it("is offered as a technician while marked, keeps the role and has no travel allowances", async () => {
    const { id } = await createUser(deps(), admin, {
      name: "Gerente Uno",
      username: "gerente",
      role: "manager",
    });
    const none = { customers: false, withdrawals: false, reports: false, travel: false };
    expect(await offered(id)).toEqual(none);

    await updateUser(deps(), admin, id, { name: "Gerente Uno", sells: true });
    expect(await getUser(deps(), admin, { userId: id })).toMatchObject({ role: "manager", sells: true });
    expect(await offered(id)).toEqual({ customers: true, withdrawals: true, reports: true, travel: false });

    await updateUser(deps(), admin, id, { name: "Gerente Uno", sells: false });
    expect(await offered(id)).toEqual(none);
  });

  it("stops being offered when deactivated", async () => {
    const { id } = await createUser(deps(), admin, {
      name: "Gerente Dos",
      username: "gerente2",
      role: "manager",
      sells: true,
    });
    await setUserActive(deps(), admin, { userId: id }, false);
    expect(await offered(id)).toMatchObject({ customers: false, withdrawals: false });
  });
});
