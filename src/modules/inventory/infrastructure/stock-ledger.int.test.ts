import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { Quantity } from "@/shared/domain/quantity";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { inventorySettings, setInventoryStart } from "../application/inventory-settings";
import { postStock, reverseStock } from "../application/stock-service";
import { createWarehouse, setWarehouseActive } from "../application/warehouse-use-cases";
import { lotRecord, stockPosting, type StockLocation, type StockSource } from "../domain/stock";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";
import { stockMovements, technicianStock } from "./inventory.tables";

const admin = actorWithRole("admin");
const ledger = () => drizzleStockLedger(testDb);
const lots = () => drizzleLotRepository(testDb);

async function setup() {
  const ids = await seedNoteFixtures();
  const deps = {
    warehouses: drizzleWarehouseRepository(testDb),
    lookups: inventoryLookups(testDb),
    stock: ledger(),
    audit: drizzleAuditTrail(testDb),
  };
  const { id: warehouseId } = await createWarehouse(deps, admin, { name: "Cuatro Cañadas" });
  const { id: technicianId } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name: "Favio Añez", username: "favio", role: "sales_technician" }),
    "temporary-password",
  );
  const lot = await lots().findOrCreate(lotRecord({ presentationId: ids.fulvin, code: "F-22" }), admin.id);
  return { ids, deps, warehouseId, technicianId, lot };
}

const move = (
  location: StockLocation,
  lotId: string,
  kind: Parameters<typeof stockPosting>[0]["kind"],
  quantity: string,
  direction: "in" | "out",
  source: StockSource = { type: "stock_count", id: crypto.randomUUID() },
) =>
  stockPosting({
    location,
    lotId,
    date: "2026-11-24",
    kind,
    quantity: Quantity.parse(quantity),
    direction,
    source,
  });

describe("kardex and balances (D6, D7)", () => {
  it("moves the balance with each movement, and a void puts it back", async () => {
    const { warehouseId, lot } = await setup();
    const count = { type: "stock_count" as const, id: crypto.randomUUID() };
    await postStock(ledger(), [move({ warehouseId }, lot.id, "opening", "120", "in", count)], admin.id);
    const delivery = { type: "delivery_note" as const, id: crypto.randomUUID() };
    await postStock(ledger(), [move({ warehouseId }, lot.id, "delivery", "20", "out", delivery)], admin.id);
    expect((await ledger().warehouseQuantity(warehouseId, lot.id)).toDecimalString()).toBe("100.000");

    await reverseStock(ledger(), delivery, "2026-11-25", admin.id);
    await reverseStock(ledger(), delivery, "2026-11-25", admin.id);
    expect((await ledger().warehouseQuantity(warehouseId, lot.id)).toDecimalString()).toBe("120.000");
    expect(await testDb.$count(stockMovements)).toBe(3);
  });

  it("never takes more than there is, and writes nothing when it would", async () => {
    const { warehouseId, technicianId, lot } = await setup();
    await postStock(ledger(), [move({ warehouseId }, lot.id, "opening", "10", "in")], admin.id);
    const withdrawal = { type: "withdrawal" as const, id: crypto.randomUUID() };
    await expect(
      postStock(
        ledger(),
        [
          move({ warehouseId }, lot.id, "withdrawal", "12", "out", withdrawal),
          move({ technicianId }, lot.id, "withdrawal", "12", "in", withdrawal),
        ],
        admin.id,
      ),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", details: { at: "warehouse" } });
    expect((await ledger().warehouseQuantity(warehouseId, lot.id)).toDecimalString()).toBe("10.000");
    expect(await testDb.$count(technicianStock)).toBe(0);
    expect(await testDb.$count(stockMovements)).toBe(1);

    // A technician can't hand in more than they hold either.
    await expect(
      postStock(ledger(), [move({ technicianId }, lot.id, "withdrawal_return", "1", "out")], admin.id),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", details: { at: "technician" } });
  });

  it("keeps the kardex append-only", async () => {
    const { warehouseId, lot } = await setup();
    await postStock(ledger(), [move({ warehouseId }, lot.id, "opening", "5", "in")], admin.id);
    await expect(testDb.execute(sql`update stock_movements set quantity = 50`)).rejects.toThrow();
    await expect(testDb.execute(sql`delete from stock_movements`)).rejects.toThrow();
  });

  it("finds a lot by its code written any way, and fills an expiry it didn't have", async () => {
    const { ids, lot } = await setup();
    const again = await lots().findOrCreate(
      lotRecord({ presentationId: ids.fulvin, code: "f 22", expiresOn: "2027-08-31" }),
      admin.id,
    );
    expect(again).toEqual({ ...lot, expiresOn: "2027-08-31" });
    const later = await lots().findOrCreate(
      lotRecord({ presentationId: ids.fulvin, code: "F-22", expiresOn: "2028-01-31" }),
      admin.id,
    );
    expect(later.expiresOn).toBe("2027-08-31");
    const unknown = await lots().findOrCreate(lotRecord({ presentationId: ids.fulvin }), admin.id);
    expect(unknown.code).toBe("S/L");
  });

  it("won't deactivate a warehouse that still holds stock", async () => {
    const { deps, warehouseId, lot } = await setup();
    await postStock(ledger(), [move({ warehouseId }, lot.id, "opening", "1", "in")], admin.id);
    await expect(setWarehouseActive(deps, admin, warehouseId, false)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    await postStock(ledger(), [move({ warehouseId }, lot.id, "count_adjustment", "1", "out")], admin.id);
    await setWarehouseActive(deps, admin, warehouseId, false);
  });
});

describe("the day inventory starts (D51)", () => {
  it("is unset until administration sets it, and the change is recorded", async () => {
    const deps = { settings: drizzleSettingsStore(testDb), audit: drizzleAuditTrail(testDb) };
    expect(await inventorySettings(deps, actorWithRole("warehouse_keeper"))).toEqual({ startsOn: null });
    await setInventoryStart(deps, admin, { startsOn: "2026-11-30" });
    await setInventoryStart(deps, admin, { startsOn: "2026-11-30" });
    expect(await inventorySettings(deps, admin)).toEqual({ startsOn: "2026-11-30" });
    expect(await testDb.$count(auditLog)).toBe(1);
    await expect(
      setInventoryStart(deps, actorWithRole("warehouse_keeper"), { startsOn: "2026-12-01" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
