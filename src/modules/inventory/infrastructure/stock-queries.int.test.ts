import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { postStock, reverseStock } from "../application/stock-service";
import { listTechnicianStock, listWarehouseStock, stockKardex } from "../application/stock-queries";
import { createWarehouse } from "../application/warehouse-use-cases";
import { lotRecord, stockPosting, type StockLocation, type StockSource } from "../domain/stock";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleStockReader } from "./drizzle-stock-reader";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");
const keeper = actorWithRole("warehouse_keeper");
const ledger = () => drizzleStockLedger(testDb);
const queryDeps = () => ({
  reader: drizzleStockReader(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  today: () => "2026-11-24",
});

const move = (
  location: StockLocation,
  lotId: string,
  kind: Parameters<typeof stockPosting>[0]["kind"],
  quantity: string,
  direction: "in" | "out",
  date = "2026-11-24",
  source: StockSource = { type: "stock_count", id: crypto.randomUUID() },
) => stockPosting({ location, lotId, date, kind, quantity: Quantity.parse(quantity), direction, source });

/** Two warehouses; Fulvin in two lots, one about to expire, and 4-energy without a known lot. */
async function stocked() {
  const ids = await seedNoteFixtures();
  const deps = {
    warehouses: drizzleWarehouseRepository(testDb),
    lookups: inventoryLookups(testDb),
    stock: ledger(),
    audit: drizzleAuditTrail(testDb),
  };
  const { id: east } = await createWarehouse(deps, admin, { name: "Cuatro Cañadas" });
  const { id: north } = await createWarehouse(deps, admin, { name: "San Pedro" });
  const lots = drizzleLotRepository(testDb);
  const soon = await lots.findOrCreate(
    lotRecord({ presentationId: ids.fulvin, code: "F-1", expiresOn: "2026-12-10" }),
    admin.id,
  );
  const later = await lots.findOrCreate(
    lotRecord({ presentationId: ids.fulvin, code: "F-2", expiresOn: "2028-01-31" }),
    admin.id,
  );
  const unknown = await lots.findOrCreate(lotRecord({ presentationId: ids.energy }), admin.id);
  await postStock(
    ledger(),
    [
      move({ warehouseId: east }, soon.id, "opening", "40", "in", "2026-11-20"),
      move({ warehouseId: east }, later.id, "opening", "200", "in", "2026-11-20"),
      move({ warehouseId: north }, unknown.id, "opening", "12", "in", "2026-11-20"),
    ],
    admin.id,
  );
  return { ids, east, north, soon, later, unknown };
}

describe("stock pages (M8)", () => {
  it("lists every warehouse's lots for any role, the soonest to expire first", async () => {
    await stocked();
    const rows = await listWarehouseStock(queryDeps(), keeper, {});
    expect(
      rows.map((row) => [row.warehouse.name, row.presentation.productName, row.lot.code, row.quantity]),
    ).toEqual([
      ["Cuatro Cañadas", "Fulvin 40-22", "F-1", "40.000"],
      ["Cuatro Cañadas", "Fulvin 40-22", "F-2", "200.000"],
      ["San Pedro", "4-energy", "S/L", "12.000"],
    ]);
  });

  it("narrows to a warehouse, a product, or the lots about to expire", async () => {
    const { north } = await stocked();
    const names = async (filter: object) =>
      (await listWarehouseStock(queryDeps(), keeper, filter)).map((row) => row.lot.code);
    expect(await names({ warehouseId: north })).toEqual(["S/L"]);
    expect(await names({ text: "fulvín" })).toEqual(["F-1", "F-2"]);
    expect(await names({ expiring: true })).toEqual(["F-1"]);
  });

  it("leaves out lots emptied, and shows what technicians hold", async () => {
    const { east, soon } = await stocked();
    const { id: technicianId } = await drizzleUserDirectory(testDb).create(
      newUserAccount({ name: "Favio Añez", username: "favio", role: "sales_technician" }),
      "temporary-password",
    );
    const withdrawal: StockSource = { type: "withdrawal", id: crypto.randomUUID() };
    await postStock(
      ledger(),
      [
        move({ warehouseId: east }, soon.id, "withdrawal", "40", "out", "2026-11-24", withdrawal),
        move({ technicianId }, soon.id, "withdrawal", "40", "in", "2026-11-24", withdrawal),
      ],
      admin.id,
    );
    expect(
      (await listWarehouseStock(queryDeps(), keeper, { warehouseId: east })).map((row) => row.lot.code),
    ).toEqual(["F-2"]);
    expect(
      (await listTechnicianStock(queryDeps(), keeper)).map((row) => [
        row.technician.name,
        row.lot.code,
        row.quantity,
      ]),
    ).toEqual([["Favio Añez", "F-1", "40.000"]]);
  });

  it("walks a presentation's kardex in a warehouse with the balance after each movement", async () => {
    const { ids, east, soon, later } = await stocked();
    const delivery: StockSource = { type: "delivery_note", id: crypto.randomUUID() };
    await postStock(
      ledger(),
      [move({ warehouseId: east }, later.id, "delivery", "50", "out", "2026-11-24", delivery)],
      admin.id,
    );
    await reverseStock(ledger(), delivery, "2026-11-25", admin.id);
    await postStock(
      ledger(),
      [move({ warehouseId: east }, soon.id, "count_adjustment", "2", "out", "2026-11-26")],
      admin.id,
    );

    const kardex = await stockKardex(queryDeps(), keeper, { warehouseId: east, presentationId: ids.fulvin });
    expect(
      kardex.movements.map((movement) => [
        movement.kind,
        movement.lot.code,
        movement.quantity,
        movement.balance,
        movement.isReversal,
      ]),
    ).toEqual([
      ["opening", "F-1", "40.000", "40.000", false],
      ["opening", "F-2", "200.000", "240.000", false],
      ["delivery", "F-2", "-50.000", "190.000", false],
      ["delivery", "F-2", "50.000", "240.000", true],
      ["count_adjustment", "F-1", "-2.000", "238.000", false],
    ]);
    await expect(
      stockKardex(queryDeps(), keeper, { warehouseId: crypto.randomUUID(), presentationId: ids.fulvin }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
