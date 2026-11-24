import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  createSupplier,
  getPurchase,
  listPurchases,
  listSuppliers,
  recordPurchase,
  setSupplierActive,
  voidPurchase,
  type PurchaseDeps,
} from "../application/purchase-use-cases";
import { postStock } from "../application/stock-service";
import { createWarehouse } from "../application/warehouse-use-cases";
import { stockPosting } from "../domain/stock";
import { drizzlePurchaseRepository, drizzleSupplierRepository } from "./drizzle-purchase-repositories";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");

const deps = (): PurchaseDeps => ({
  suppliers: drizzleSupplierRepository(testDb),
  purchases: drizzlePurchaseRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => "2026-11-27",
});

async function setup() {
  const ids = await seedNoteFixtures();
  const { id: warehouseId } = await createWarehouse(
    { warehouses: deps().warehouses, lookups: deps().lookups, stock: deps().stock, audit: deps().audit },
    admin,
    { name: "San Pedro" },
  );
  const { id: supplierId } = await createSupplier(deps(), admin, {
    name: "Jisa Agro S.A.",
    taxId: "1023456028",
  });
  const input = (overrides: object = {}) => ({
    supplierId,
    warehouseId,
    purchaseDate: "2026-11-24",
    terms: "credit",
    exchangeRate: "6,96",
    invoiceNumber: "4471",
    lines: [
      {
        presentationId: ids.fulvin,
        lotCode: "F-30",
        expiresOn: "2028-05-31",
        quantity: "400",
        unitPrice: "7,50",
      },
      { presentationId: ids.energy, lotCode: "", quantity: "24", unitPrice: "3" },
    ],
    ...overrides,
  });
  return { ids, warehouseId, supplierId, input };
}

const held = async (warehouseId: string) =>
  Object.fromEntries(
    (await drizzleStockLedger(testDb).warehouseBalances(warehouseId)).map((row) => [
      row.lotId,
      row.quantity.toDecimalString(),
    ]),
  );

describe("suppliers and purchases (M9, D57)", () => {
  it("receives each lot into the warehouse the purchase names, with its expiry and dollar price", async () => {
    const { warehouseId, input } = await setup();
    const { id } = await recordPurchase(deps(), admin, input());
    const purchase = await getPurchase(deps(), admin, id);
    expect(purchase).toMatchObject({
      status: "confirmed",
      supplier: { name: "Jisa Agro S.A." },
      warehouse: { name: "San Pedro" },
      exchangeRate: "6.9600",
      invoiceNumber: "4471",
      total: "3072.00",
    });
    expect(
      purchase.lines.map((line) => [line.lot.code, line.lot.expiresOn, line.quantity, line.total]),
    ).toEqual([
      ["S/L", null, "24.000", "72.00"],
      ["F-30", "2028-05-31", "400.000", "3000.00"],
    ]);
    expect(Object.values(await held(warehouseId)).toSorted()).toEqual(["24.000", "400.000"]);
  });

  it("filters the history by supplier, product and period", async () => {
    const { ids, input } = await setup();
    await recordPurchase(deps(), admin, input());
    const { id: other } = await createSupplier(deps(), admin, { name: "Agrosol" });
    await recordPurchase(
      deps(),
      admin,
      input({
        supplierId: other,
        purchaseDate: "2026-12-02",
        lines: [{ presentationId: ids.energy, quantity: "10", unitPrice: "3.20" }],
      }),
    );
    const names = async (filter: object) =>
      (await listPurchases(deps(), admin, filter)).map((row) => row.supplier.name);
    expect(await names({})).toEqual(["Agrosol", "Jisa Agro S.A."]);
    expect(await names({ supplierId: other })).toEqual(["Agrosol"]);
    expect(await names({ presentationId: ids.fulvin })).toEqual(["Jisa Agro S.A."]);
    expect(await names({ from: "2026-12-01" })).toEqual(["Agrosol"]);
  });

  it("is voided while its stock is still in the warehouse, and not after part of it left", async () => {
    const { warehouseId, input } = await setup();
    const first = await recordPurchase(deps(), admin, input());
    await voidPurchase(deps(), admin, first.id, { reason: "Se cargó dos veces" });
    expect(Object.values(await held(warehouseId))).toEqual([]);

    const second = await recordPurchase(deps(), admin, input());
    const lotId = (await getPurchase(deps(), admin, second.id)).lines.find(
      (line) => line.lot.code === "F-30",
    )!.lot.id;
    await postStock(
      deps().stock,
      [
        stockPosting({
          location: { warehouseId },
          lotId,
          date: "2026-11-25",
          kind: "delivery",
          quantity: Quantity.parse("10"),
          direction: "out",
          source: { type: "delivery_note", id: crypto.randomUUID() },
        }),
      ],
      admin.id,
    );
    await expect(voidPurchase(deps(), admin, second.id, { reason: "Error de precio" })).rejects.toMatchObject(
      {
        details: {
          fieldErrors: { reason: ["Ya salió del almacén parte de lo comprado: no se puede anular."] },
        },
      },
    );
  });

  it("is administration's, and takes only active suppliers", async () => {
    const { supplierId, input } = await setup();
    await expect(createSupplier(deps(), admin, { name: "jisa  agro s.a." })).rejects.toMatchObject({
      code: "DUPLICATE",
    });
    await setSupplierActive(deps(), admin, supplierId, false);
    await expect(recordPurchase(deps(), admin, input())).rejects.toMatchObject({
      details: { fieldErrors: { supplierId: ["Elige un proveedor activo."] } },
    });
    for (const role of ["sales_technician", "warehouse_keeper"] as const) {
      await expect(listSuppliers(deps(), actorWithRole(role))).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });
});
