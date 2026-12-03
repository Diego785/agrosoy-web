import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { presentations } from "@/modules/catalog/infrastructure/catalog.tables";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import {
  approveCount,
  openCount,
  saveCountLine,
  submitCount,
} from "@/modules/inventory/application/count-use-cases";
import {
  createSupplier,
  recordPurchase,
  voidPurchase,
} from "@/modules/inventory/application/purchase-use-cases";
import { shipTransfer } from "@/modules/inventory/application/transfer-use-cases";
import { createWarehouse } from "@/modules/inventory/application/warehouse-use-cases";
import { recordWithdrawal } from "@/modules/inventory/application/withdrawal-use-cases";
import { lotRecord } from "@/modules/inventory/domain/stock";
import { drizzleCountRepository } from "@/modules/inventory/infrastructure/drizzle-count-repository";
import {
  drizzlePurchaseRepository,
  drizzleSupplierRepository,
} from "@/modules/inventory/infrastructure/drizzle-purchase-repositories";
import {
  drizzleLotRepository,
  drizzleStockLedger,
} from "@/modules/inventory/infrastructure/drizzle-stock-ledger";
import { drizzleStockReader } from "@/modules/inventory/infrastructure/drizzle-stock-reader";
import { drizzleTransferRepository } from "@/modules/inventory/infrastructure/drizzle-transfer-repository";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { drizzleWithdrawalRepository } from "@/modules/inventory/infrastructure/drizzle-withdrawal-repository";
import { inventoryLookups } from "@/modules/inventory/infrastructure/inventory-lookups";
import type { Role } from "@/shared/domain/role";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { countDifferences } from "../application/count-differences-report";
import type { InventoryReportDeps } from "../application/inventory-report-ports";
import { purchasesReport } from "../application/purchases-report";
import { expiringLots, kardexReport, stockReport } from "../application/stock-reports";
import { drizzleInventoryReportReader } from "./drizzle-inventory-report-reader";

const admin = actorWithRole("admin");

const inventory = {
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
  counts: drizzleCountRepository(testDb),
  suppliers: drizzleSupplierRepository(testDb),
  purchases: drizzlePurchaseRepository(testDb),
  transfers: drizzleTransferRepository(testDb),
  withdrawals: drizzleWithdrawalRepository(testDb),
  today: () => "2026-12-01",
};

const reportDeps = (today = "2026-12-01"): InventoryReportDeps => ({
  stock: drizzleStockReader(testDb),
  inventory: drizzleInventoryReportReader(testDb),
  today: () => today,
});

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

async function count(
  warehouseId: string,
  countDate: string,
  keeper: ReturnType<typeof actorWithRole>,
  lines: { presentationId: string; lotCode?: string; quantity: string }[],
) {
  const { id } = await openCount(inventory, admin, { warehouseId, countDate });
  for (const line of lines) await saveCountLine(inventory, keeper, id, line);
  await submitCount(inventory, keeper, id);
  await approveCount(inventory, admin, id, { reason: "Conteo mensual" });
}

/**
 * Cuatro Cañadas, kept by Saúl, opens with 10 L of Fulvin F-29 and buys from two suppliers; San
 * Pedro buys too. Favio takes 40 L out unconfirmed, 4 cans of 4-energy travel to San Pedro, and
 * the count of 30 November finds Fulvin 5 L short and a can of 4-energy over.
 */
async function stocked() {
  const ids = await seedNoteFixtures();
  const saul = await user("Saul Avila", "warehouse_keeper");
  const favio = await user("Favio Anez", "sales_technician");
  const { id: east } = await createWarehouse(inventory, admin, {
    name: "Cuatro Cañadas",
    keeperId: saul.id,
  });
  const { id: north } = await createWarehouse(inventory, admin, { name: "San Pedro" });
  await count(east, "2026-11-23", saul, [{ presentationId: ids.fulvin, lotCode: "F-29", quantity: "10" }]);

  const { id: jisa } = await createSupplier(inventory, admin, { name: "Jisa Agro S.A." });
  const { id: este } = await createSupplier(inventory, admin, { name: "Agroquímica del Este" });
  const purchase = (overrides: object) => ({
    supplierId: jisa,
    warehouseId: east,
    terms: "credit",
    exchangeRate: "6.96",
    ...overrides,
  });
  await recordPurchase(
    inventory,
    admin,
    purchase({
      purchaseDate: "2026-11-24",
      invoiceNumber: "4471",
      lines: [
        {
          presentationId: ids.fulvin,
          lotCode: "F-30",
          expiresOn: "2028-05-31",
          quantity: "400",
          unitPrice: "7.50",
        },
        { presentationId: ids.energy, quantity: "24", unitPrice: "3" },
      ],
    }),
  );
  const voided = await recordPurchase(
    inventory,
    admin,
    purchase({
      purchaseDate: "2026-11-25",
      lines: [{ presentationId: ids.energy, quantity: "10", unitPrice: "2" }],
    }),
  );
  await voidPurchase(inventory, admin, voided.id, { reason: "Cargada dos veces" });
  await recordPurchase(
    inventory,
    admin,
    purchase({
      supplierId: este,
      terms: "cash",
      purchaseDate: "2026-11-28",
      invoiceNumber: "A-77",
      lines: [
        {
          presentationId: ids.fulvin,
          lotCode: "F-31",
          expiresOn: "2026-12-20",
          quantity: "200",
          unitPrice: "7.80",
        },
      ],
    }),
  );
  await recordPurchase(
    inventory,
    admin,
    purchase({
      warehouseId: north,
      terms: "cash",
      purchaseDate: "2026-11-29",
      lines: [{ presentationId: ids.fulvin, lotCode: "F-30", quantity: "100", unitPrice: "7.40" }],
    }),
  );

  const lotId = async (presentationId: string, code?: string) =>
    (await inventory.lots.findOrCreate(lotRecord({ presentationId, code }), admin.id)).id;
  await recordWithdrawal(inventory, favio, {
    direction: "out",
    warehouseId: east,
    withdrawalDate: "2026-11-26",
    lines: [{ presentationId: ids.fulvin, lotId: await lotId(ids.fulvin, "F-30"), quantity: "40" }],
  });
  await shipTransfer(inventory, admin, {
    fromWarehouseId: east,
    toWarehouseId: north,
    shippedOn: "2026-11-29",
    lines: [{ presentationId: ids.energy, lotId: await lotId(ids.energy), quantity: "4" }],
  });
  await count(east, "2026-11-30", saul, [
    { presentationId: ids.fulvin, lotCode: "F-29", quantity: "10" },
    { presentationId: ids.fulvin, lotCode: "F-30", quantity: "355" },
    { presentationId: ids.fulvin, lotCode: "F-31", quantity: "200" },
    { presentationId: ids.energy, quantity: "21" },
  ]);
  return { ids, saul, favio, east, north, jisa, este };
}

describe("inventory and purchasing reports (9–13)", () => {
  it("9 shows each warehouse's lots, what travels, what technicians hold and what waits", async () => {
    const { ids, saul, north } = await stocked();
    const report = await stockReport(reportDeps(), saul, {});
    expect(
      report.warehouses.map(({ warehouse, rows }) => [
        warehouse.name,
        rows.map((row) => [row.presentation.productName, row.lot.code, row.quantity]),
      ]),
    ).toEqual([
      [
        "Cuatro Cañadas",
        [
          ["4-energy", "S/L", "21.000"],
          ["Fulvin 40-22", "F-31", "200.000"],
          ["Fulvin 40-22", "F-30", "355.000"],
          ["Fulvin 40-22", "F-29", "10.000"],
        ],
      ],
      ["San Pedro", [["Fulvin 40-22", "F-30", "100.000"]]],
    ]);
    expect(report.inTransit).toMatchObject([
      {
        from: { name: "Cuatro Cañadas" },
        to: { name: "San Pedro" },
        lot: { code: "S/L" },
        quantity: "4.000",
      },
    ]);
    // A keeper sees what every technician holds, as on the stock page (M1).
    expect(report.technicians).toMatchObject([
      { technician: { name: "Favio Anez" }, lot: { code: "F-30" }, quantity: "40.000", since: "2026-11-26" },
    ]);
    expect(report.unconfirmed).toMatchObject([
      {
        withdrawalDate: "2026-11-26",
        direction: "out",
        warehouse: { name: "Cuatro Cañadas" },
        technician: { name: "Favio Anez" },
        quantity: "40.000",
      },
    ]);

    const toNorth = await stockReport(reportDeps(), saul, { warehouse: north });
    expect(toNorth.warehouses.map(({ warehouse }) => warehouse.name)).toEqual(["San Pedro"]);
    expect(toNorth.inTransit).toHaveLength(1);
    expect(toNorth.unconfirmed).toEqual([]);
    expect(toNorth.technicians).toHaveLength(1);

    const energy = await stockReport(reportDeps(), saul, { product: await productOf(ids.energy) });
    expect(energy.warehouses.flatMap(({ rows }) => rows.map((row) => row.lot.code))).toEqual(["S/L"]);
    expect(energy.technicians).toEqual([]);
  });

  it("10 walks a warehouse's kardex from a date, with the balance before it", async () => {
    const { ids, saul, east } = await stocked();
    expect(await kardexReport(reportDeps(), saul, {})).toEqual({ warehouseChosen: false, sections: [] });

    const report = await kardexReport(reportDeps(), saul, {
      warehouse: east,
      product: await productOf(ids.fulvin),
      from: "2026-11-25",
      to: "2026-11-30",
    });
    expect(report.sections).toHaveLength(1);
    const [fulvin] = report.sections;
    expect(fulvin).toMatchObject({
      presentation: { productName: "Fulvin 40-22" },
      opening: "410.000",
      totals: { in: "200.000", out: "45.000", closing: "565.000" },
    });
    expect(
      fulvin!.movements.map((movement) => [
        movement.date,
        movement.kind,
        movement.lot.code,
        movement.quantity,
        movement.balance,
      ]),
    ).toEqual([
      ["2026-11-26", "withdrawal", "F-30", "-40.000", "370.000"],
      ["2026-11-28", "purchase_receipt", "F-31", "200.000", "570.000"],
      ["2026-11-30", "count_adjustment", "F-30", "-5.000", "565.000"],
    ]);
    expect(fulvin!.movements.map((movement) => movement.document)).toMatchObject([
      { technicianName: "Favio Anez" },
      { supplierName: "Agroquímica del Este", invoiceNumber: "A-77" },
      { supplierName: null, technicianName: null },
    ]);

    const all = await kardexReport(reportDeps(), saul, { warehouse: east });
    expect(all.sections.map((section) => [section.presentation.productName, section.opening])).toEqual([
      ["4-energy", null],
      ["Fulvin 40-22", null],
    ]);
    // The voided purchase came in and went out again; the transfer left.
    expect(all.sections[0]!.movements.map((movement) => [movement.kind, movement.quantity])).toEqual([
      ["purchase_receipt", "24.000"],
      ["purchase_receipt", "10.000"],
      ["transfer_out", "-4.000"],
      ["count_adjustment", "1.000"],
      ["purchase_receipt", "-10.000"],
    ]);
    expect(all.sections[0]!.movements[4]!.isReversal).toBe(true);
  });

  it("11 groups the lots expired or expiring within 30, 60 and 90 days", async () => {
    const { saul } = await stocked();
    expect((await expiringLots(reportDeps("2026-12-01"), saul, {})).groups).toMatchObject([
      { status: "30", rows: [{ warehouse: { name: "Cuatro Cañadas" }, lot: { code: "F-31" }, days: 19 }] },
    ]);
    expect((await expiringLots(reportDeps("2026-12-25"), saul, {})).groups).toMatchObject([
      { status: "expired", rows: [{ lot: { code: "F-31" }, days: -5, quantity: "200.000" }] },
    ]);
    expect((await expiringLots(reportDeps("2026-06-01"), saul, {})).groups).toEqual([]);
  });

  it("12 lists each count's shortages and surpluses, leaving out the opening count", async () => {
    const { ids, saul } = await stocked();
    const report = await countDifferences(reportDeps(), saul, {});
    expect(report.counts).toMatchObject([
      {
        countDate: "2026-11-30",
        warehouse: { name: "Cuatro Cañadas" },
        countedByName: "Saul Avila",
        shortLots: 1,
        overLots: 1,
        shortLiters: "5.000",
        shortKilos: "0.000",
        overLiters: "0.250",
        overKilos: "0.000",
      },
    ]);
    expect(
      report.lines.map((line) => [
        line.presentation.productName,
        line.lot.code,
        line.system,
        line.counted,
        line.difference,
      ]),
    ).toEqual([
      ["4-energy", "S/L", "20.000", "21.000", "1.000"],
      ["Fulvin 40-22", "F-30", "360.000", "355.000", "-5.000"],
    ]);

    const energy = await countDifferences(reportDeps(), saul, { product: await productOf(ids.energy) });
    expect(energy.counts).toMatchObject([{ shortLots: 0, overLots: 1, shortLiters: "0.000" }]);
    expect(await countDifferences(reportDeps(), saul, { to: "2026-11-29" })).toMatchObject({
      counts: [],
      lines: [],
    });
  });

  it("13 compares each product's cost across suppliers and months, without voided purchases", async () => {
    const { ids, favio, jisa } = await stocked();
    const report = await purchasesReport(reportDeps(), admin, {});
    expect(report.suppliers).toMatchObject([
      {
        supplier: { name: "Agroquímica del Este" },
        purchases: 1,
        cash: "1560.00",
        credit: "0.00",
        total: "1560.00",
      },
      {
        supplier: { name: "Jisa Agro S.A." },
        purchases: 2,
        cash: "740.00",
        credit: "3072.00",
        total: "3812.00",
      },
    ]);
    expect(report.totals).toEqual({ purchases: 3, cash: "2300.00", credit: "3072.00", total: "5372.00" });
    expect(
      report.costs.map((cost) => [
        cost.presentation.productName,
        cost.periodStart,
        cost.supplier.name,
        cost.quantity,
        cost.average,
        cost.lowest,
        cost.highest,
        cost.total,
      ]),
    ).toEqual([
      ["4-energy", "2026-11-01", "Jisa Agro S.A.", "24.000", "3.0000", "3.00", "3.00", "72.00"],
      ["Fulvin 40-22", "2026-11-01", "Agroquímica del Este", "200.000", "7.8000", "7.80", "7.80", "1560.00"],
      ["Fulvin 40-22", "2026-11-01", "Jisa Agro S.A.", "500.000", "7.4800", "7.40", "7.50", "3740.00"],
    ]);
    expect(report.lines.map((line) => [line.purchaseDate, line.lot.code, line.total])).toEqual([
      ["2026-11-24", "S/L", "72.00"],
      ["2026-11-24", "F-30", "3000.00"],
      ["2026-11-28", "F-31", "1560.00"],
      ["2026-11-29", "F-30", "740.00"],
    ]);

    const fulvinFromJisa = await purchasesReport(reportDeps(), admin, {
      supplier: jisa,
      product: await productOf(ids.fulvin),
    });
    expect(fulvinFromJisa.totals).toEqual({
      purchases: 2,
      cash: "740.00",
      credit: "3000.00",
      total: "3740.00",
    });
    await expect(purchasesReport(reportDeps(), favio, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

/** The product a presentation belongs to: the report filters by product. */
async function productOf(presentationId: string): Promise<string> {
  const [row] = await testDb
    .select({ productId: presentations.productId })
    .from(presentations)
    .where(eq(presentations.id, presentationId));
  return row!.productId;
}
