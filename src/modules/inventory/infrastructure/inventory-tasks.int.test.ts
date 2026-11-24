import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { Actor } from "@/shared/application/actor";
import { inventoryTasks, type InventoryTaskDeps } from "../application/inventory-tasks";
import { listStockMinimums, setStockMinimum, type MinimumDeps } from "../application/minimum-use-cases";
import { postStock } from "../application/stock-service";
import { createWarehouse } from "../application/warehouse-use-cases";
import { lotRecord, stockPosting } from "../domain/stock";
import { drizzleCountRepository } from "./drizzle-count-repository";
import { drizzleStockMinimumRepository } from "./drizzle-minimum-repository";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleStockReader } from "./drizzle-stock-reader";
import { drizzleTransferRepository } from "./drizzle-transfer-repository";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { drizzleWithdrawalRepository } from "./drizzle-withdrawal-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");

const minimumDeps = (): MinimumDeps => ({
  minimums: drizzleStockMinimumRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
});

const taskDeps = (): InventoryTaskDeps => ({
  transfers: drizzleTransferRepository(testDb),
  withdrawals: drizzleWithdrawalRepository(testDb),
  counts: drizzleCountRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  reader: drizzleStockReader(testDb),
  minimums: drizzleStockMinimumRepository(testDb),
  today: () => "2026-11-27",
});

async function setup() {
  const ids = await seedNoteFixtures();
  const warehouses = {
    warehouses: drizzleWarehouseRepository(testDb),
    lookups: inventoryLookups(testDb),
    stock: drizzleStockLedger(testDb),
    audit: drizzleAuditTrail(testDb),
  };
  const { id: warehouseId } = await createWarehouse(warehouses, admin, { name: "San Pedro" });
  const receive = async (
    presentationId: string,
    code: string,
    expiresOn: string | null,
    quantity: string,
  ) => {
    const lot = await drizzleLotRepository(testDb).findOrCreate(
      lotRecord({ presentationId, code, expiresOn: expiresOn ?? "" }),
      admin.id,
    );
    await postStock(
      drizzleStockLedger(testDb),
      [
        stockPosting({
          location: { warehouseId },
          lotId: lot.id,
          date: "2026-11-24",
          kind: "purchase_receipt",
          quantity: Quantity.parse(quantity),
          direction: "in",
          source: { type: "purchase", id: crypto.randomUUID() },
        }),
      ],
      admin.id,
    );
  };
  return { ids, warehouseId, receive };
}

describe("minimum stock (D58)", () => {
  it("compares the minimum with every lot of the product in the warehouse, and is removed when empty", async () => {
    const { ids, warehouseId, receive } = await setup();
    await receive(ids.fulvin, "F-1", null, "8");
    await receive(ids.fulvin, "F-2", "2028-01-31", "4");
    await setStockMinimum(minimumDeps(), admin, { warehouseId, presentationId: ids.fulvin, minimum: "15" });
    await setStockMinimum(minimumDeps(), admin, { warehouseId, presentationId: ids.energy, minimum: "2" });
    const shown = async () =>
      (await listStockMinimums(minimumDeps(), admin, { warehouseId })).map((row) => [
        row.presentation.id,
        row.held,
        row.minimum,
        row.below,
      ]);
    expect(await shown()).toEqual(
      expect.arrayContaining([
        [ids.fulvin, "12.000", "15.000", true],
        [ids.energy, "0.000", "2.000", true],
      ]),
    );
    await setStockMinimum(minimumDeps(), admin, { warehouseId, presentationId: ids.fulvin, minimum: "12" });
    await setStockMinimum(minimumDeps(), admin, { warehouseId, presentationId: ids.energy, minimum: "" });
    expect(await shown()).toEqual([[ids.fulvin, "12.000", "12.000", false]]);
  });

  it("is administration's", async () => {
    const { ids, warehouseId } = await setup();
    await expect(
      setStockMinimum(minimumDeps(), actorWithRole("warehouse_keeper"), {
        warehouseId,
        presentationId: ids.fulvin,
        minimum: "5",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("what waits in inventory on the home page", () => {
  it("counts expiring lots and products below their minimum for administration, and nothing for a technician", async () => {
    const { ids, warehouseId, receive } = await setup();
    await receive(ids.fulvin, "VENCIDO", "2026-11-20", "3");
    await receive(ids.fulvin, "PRONTO", "2026-12-20", "3");
    await receive(ids.fulvin, "LEJOS", "2027-06-30", "3");
    await setStockMinimum(minimumDeps(), admin, { warehouseId, presentationId: ids.energy, minimum: "1" });
    expect(await inventoryTasks(taskDeps(), admin)).toMatchObject({
      transfersToReceive: { count: 0 },
      withdrawalsToConfirm: { count: 0 },
      lots: { expired: 1, expiring: 1 },
      belowMinimum: 1,
    });
    const technician: Actor = actorWithRole("sales_technician");
    expect(await inventoryTasks(taskDeps(), technician)).toBeNull();
  });
});
