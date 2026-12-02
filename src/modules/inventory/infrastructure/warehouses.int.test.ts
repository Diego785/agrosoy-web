import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { testDb } from "@test/test-database";
import { zoneRecord } from "@/modules/customers/domain/zone";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  createWarehouse,
  getWarehouse,
  listWarehouses,
  setWarehouseActive,
  updateWarehouse,
  warehouseFormOptions,
  type WarehouseDeps,
} from "../application/warehouse-use-cases";
import { drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");

const deps = (): WarehouseDeps => ({
  warehouses: drizzleWarehouseRepository(testDb),
  lookups: inventoryLookups(testDb),
  stock: drizzleStockLedger(testDb),
  audit: drizzleAuditTrail(testDb),
});

async function zone(name: string) {
  return (await drizzleZoneRepository(testDb).insert(zoneRecord(name))).id;
}

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return id;
}

describe("warehouses (M8)", () => {
  it("creates a warehouse with its zone and keeper, listed for every role", async () => {
    const east = await zone("Este");
    const keeperId = await user("Saul Enrique", "warehouse_keeper");
    const { id } = await createWarehouse(deps(), admin, {
      name: " Cuatro  Cañadas ",
      zoneId: east,
      keeperId,
    });

    const technician = actorWithRole("sales_technician");
    expect(await listWarehouses(deps(), technician)).toEqual([
      {
        id,
        name: "Cuatro Cañadas",
        isActive: true,
        zone: { id: east, name: "Este", isActive: true },
        keeper: { id: keeperId, name: "Saul Enrique", isActive: true },
      },
    ]);
    const actions = await testDb
      .select({ action: auditLog.action, payload: auditLog.payload })
      .from(auditLog);
    expect(actions).toContainEqual(
      expect.objectContaining({
        action: "inventory.create_warehouse",
        payload: expect.objectContaining({ name: "Cuatro Cañadas" }),
      }),
    );
  });

  it("rejects a second warehouse with the same name, written another way", async () => {
    await createWarehouse(deps(), admin, { name: "San Pedro" });
    await expect(createWarehouse(deps(), admin, { name: "san  pedro" })).rejects.toMatchObject({
      code: "DUPLICATE",
      details: { field: "name" },
    });
  });

  it("takes a keeper or a technician who is active, and an active zone", async () => {
    const office = await user("Liz Rojas", "admin");
    const technicianId = await user("Favio Añez", "sales_technician");
    const closedZone = await zone("Chiquitania");
    await drizzleZoneRepository(testDb).setActive(closedZone, false);

    await expect(
      createWarehouse(deps(), admin, { name: "San Pablo", keeperId: office }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { keeperId: ["Elige un encargado o técnico activo."] } },
    });
    await expect(
      createWarehouse(deps(), admin, { name: "San Pablo", zoneId: closedZone }),
    ).rejects.toMatchObject({ details: { fieldErrors: { zoneId: ["Elige una zona activa."] } } });
    const { id } = await createWarehouse(deps(), admin, { name: "San Pablo", keeperId: technicianId });
    expect((await getWarehouse(deps(), admin, id)).keeper?.name).toBe("Favio Añez");
  });

  it("keeps a zone and keeper deactivated after they were chosen, and offers them on its form", async () => {
    const north = await zone("Norte");
    const keeperId = await user("Hugo Vaca", "warehouse_keeper");
    const { id } = await createWarehouse(deps(), admin, { name: "San Pedro", zoneId: north, keeperId });
    await drizzleZoneRepository(testDb).setActive(north, false);
    await drizzleUserDirectory(testDb).setActive(keeperId, false);

    await updateWarehouse(deps(), admin, id, { name: "San Pedro (central norte)", zoneId: north, keeperId });
    const warehouse = await getWarehouse(deps(), admin, id);
    expect(warehouse).toMatchObject({
      name: "San Pedro (central norte)",
      zone: { id: north, isActive: false },
      keeper: { id: keeperId, isActive: false },
    });
    const options = await warehouseFormOptions(deps(), admin, warehouse);
    expect(options.zones.map((option) => option.id)).toContain(north);
    expect(options.keepers.map((option) => option.id)).toContain(keeperId);
  });

  it("is deactivated and reactivated, never deleted, and only administration manages it", async () => {
    const { id } = await createWarehouse(deps(), admin, { name: "Chiquitos" });
    await setWarehouseActive(deps(), admin, id, false);
    await createWarehouse(deps(), admin, { name: "Yapacaní" });
    expect(
      (await listWarehouses(deps(), admin)).map((warehouse) => [warehouse.name, warehouse.isActive]),
    ).toEqual([
      ["Yapacaní", true],
      ["Chiquitos", false],
    ]);
    await setWarehouseActive(deps(), admin, id, true);
    expect((await getWarehouse(deps(), admin, id)).isActive).toBe(true);

    for (const role of ["sales_technician", "warehouse_keeper"] as const) {
      await expect(createWarehouse(deps(), actorWithRole(role), { name: "Otro" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
  });
});
