import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  approveCount,
  cancelCount,
  getCount,
  listCounts,
  openCount,
  removeCountLine,
  reopenCount,
  saveCountLine,
  submitCount,
  type CountDeps,
} from "../application/count-use-cases";
import { postStock } from "../application/stock-service";
import { createWarehouse } from "../application/warehouse-use-cases";
import { stockPosting } from "../domain/stock";
import { drizzleCountRepository } from "./drizzle-count-repository";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleStockReader } from "./drizzle-stock-reader";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");

const deps = (): CountDeps => ({
  counts: drizzleCountRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
});

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

/** Cuatro Cañadas, kept by Saúl. */
async function setup() {
  const ids = await seedNoteFixtures();
  const saul = await user("Saul Avila", "warehouse_keeper");
  const { id: warehouseId } = await createWarehouse(
    { ...deps(), warehouses: drizzleWarehouseRepository(testDb) },
    admin,
    { name: "Cuatro Cañadas", keeperId: saul.id },
  );
  return { ids, saul, warehouseId };
}

/** What the warehouse holds, lot code → quantity. */
async function held(warehouseId: string) {
  const rows = await drizzleStockReader(testDb).warehouseStock({ warehouseId });
  return Object.fromEntries(
    rows.map((row) => [`${row.presentation.productName} ${row.lot.code}`, row.quantity]),
  );
}

describe("counts and opening stock (proposal, section 7; D51)", () => {
  it("turns a warehouse's first approved count into its opening stock", async () => {
    const { ids, saul, warehouseId } = await setup();
    const { id } = await openCount(deps(), admin, { warehouseId, countDate: "2026-11-30" });
    await saveCountLine(deps(), saul, id, {
      presentationId: ids.fulvin,
      lotCode: "F-22",
      expiresOn: "2027-08-31",
      quantity: "180",
    });
    await saveCountLine(deps(), saul, id, { presentationId: ids.fulvin, lotCode: "f 22", quantity: "200" });
    await saveCountLine(deps(), saul, id, { presentationId: ids.energy, quantity: "12,5" });
    // Said before anyone approves it, so nobody expects stock from opening it (administration, 16 December).
    expect((await getCount(deps(), saul, id)).isOpening).toBe(true);
    await submitCount(deps(), saul, id);
    expect((await listCounts(deps(), admin)).map((count) => count.isOpening)).toEqual([true]);
    await approveCount(deps(), admin, id, { reason: "Conteo de inicio del sistema" });

    expect(await held(warehouseId)).toEqual({ "Fulvin 40-22 F-22": "200.000", "4-energy S/L": "12.500" });
    const count = await getCount(deps(), saul, id);
    expect(count).toMatchObject({
      status: "approved",
      isOpening: true,
      reason: "Conteo de inicio del sistema",
    });
    const reader = drizzleStockReader(testDb);
    const kardex = await reader.kardex(warehouseId, ids.fulvin);
    expect(kardex.map((movement) => [movement.kind, movement.quantity, movement.date])).toEqual([
      ["opening", "200.000", "2026-11-30"],
    ]);
  });

  it("adjusts later counts against what the system held when the keeper finished", async () => {
    const { ids, saul, warehouseId } = await setup();
    const first = await openCount(deps(), admin, { warehouseId, countDate: "2026-11-30" });
    await saveCountLine(deps(), saul, first.id, {
      presentationId: ids.fulvin,
      lotCode: "F-22",
      quantity: "200",
    });
    await saveCountLine(deps(), saul, first.id, { presentationId: ids.energy, quantity: "10" });
    await submitCount(deps(), saul, first.id);
    await approveCount(deps(), admin, first.id, { reason: "Inicio" });

    const second = await openCount(deps(), admin, { warehouseId, countDate: "2026-12-07" });
    await saveCountLine(deps(), saul, second.id, {
      presentationId: ids.fulvin,
      lotCode: "F-22",
      quantity: "195",
    });
    await submitCount(deps(), saul, second.id);
    // A delivery after the keeper finished doesn't change the differences reviewed.
    const lot = (await drizzleStockReader(testDb).warehouseStock({ warehouseId })).find(
      (row) => row.lot.code === "F-22",
    )!.lot;
    await postStock(
      deps().stock,
      [
        stockPosting({
          location: { warehouseId },
          lotId: lot.id,
          date: "2026-12-08",
          kind: "delivery",
          quantity: Quantity.parse("20"),
          direction: "out",
          source: { type: "delivery_note", id: crypto.randomUUID() },
        }),
      ],
      admin.id,
    );
    const review = await getCount(deps(), admin, second.id);
    expect(review.isOpening).toBe(false);
    expect(review.lines.map((line) => [line.lot.code, line.system, line.counted])).toEqual([
      ["F-22", "200.000", "195.000"],
      ["S/L", "10.000", null],
    ]);
    await approveCount(deps(), admin, second.id, { reason: "Conteo semanal" });
    // 200 − 5 short − 20 delivered; the energy nobody counted is gone.
    expect(await held(warehouseId)).toEqual({ "Fulvin 40-22 F-22": "175.000" });
    expect((await getCount(deps(), admin, second.id)).isOpening).toBe(false);
  });

  it("corrects only the products chosen when it is partial, never on the first count", async () => {
    const { ids, saul, warehouseId } = await setup();
    // The opening stock comes from the whole warehouse.
    await expect(
      openCount(deps(), admin, { warehouseId, countDate: "2026-11-30", presentationIds: [ids.energy] }),
    ).rejects.toMatchObject({
      details: {
        fieldErrors: {
          presentationIds: ["El primer conteo de un almacén es completo: de él sale su stock inicial."],
        },
      },
    });
    const first = await openCount(deps(), admin, { warehouseId, countDate: "2026-11-30" });
    expect((await getCount(deps(), admin, first.id)).products).toEqual([]);
    await saveCountLine(deps(), saul, first.id, {
      presentationId: ids.fulvin,
      lotCode: "F-22",
      quantity: "200",
    });
    await saveCountLine(deps(), saul, first.id, { presentationId: ids.energy, quantity: "80" });
    await submitCount(deps(), saul, first.id);
    await approveCount(deps(), admin, first.id, { reason: "Inicio" });

    // 4-Energy was entered as 80 and there were 40: only it is counted again.
    const partial = await openCount(deps(), admin, {
      warehouseId,
      countDate: "2026-12-02",
      presentationIds: [ids.energy, ids.energy],
    });
    const opened = await getCount(deps(), admin, partial.id);
    expect(opened.products.map((product) => product.id)).toEqual([ids.energy]);
    expect(opened.isOpening).toBe(false);
    expect((await listCounts(deps(), admin)).map((count) => count.partial)).toEqual([true, false]);
    await expect(
      saveCountLine(deps(), saul, partial.id, { presentationId: ids.fulvin, lotCode: "F-22", quantity: "1" }),
    ).rejects.toMatchObject({
      details: {
        fieldErrors: { presentationId: ["Este conteo es solo de los productos elegidos al abrirlo."] },
      },
    });
    await saveCountLine(deps(), saul, partial.id, { presentationId: ids.energy, quantity: "40" });
    await submitCount(deps(), saul, partial.id);
    // Fulvin, not counted this time, isn't taken for a shortage.
    expect(
      (await getCount(deps(), admin, partial.id)).lines.map((line) => [
        line.lot.code,
        line.system,
        line.counted,
      ]),
    ).toEqual([["S/L", "80.000", "40.000"]]);
    await approveCount(deps(), admin, partial.id, { reason: "Se contó mal el 4-Energy" });
    expect(await held(warehouseId)).toEqual({ "Fulvin 40-22 F-22": "200.000", "4-energy S/L": "40.000" });
  });

  it("is blind for the keeper until it is approved, and only the warehouse's keeper enters it", async () => {
    const { ids, saul, warehouseId } = await setup();
    const other = await user("Hugo Vaca", "warehouse_keeper");
    const technician = await user("Favio Anez", "sales_technician");
    const { id } = await openCount(deps(), admin, { warehouseId, countDate: "2026-11-30" });
    const line = { presentationId: ids.fulvin, lotCode: "F-22", quantity: "5" };
    for (const outsider of [other, technician]) {
      await expect(saveCountLine(deps(), outsider, id, line)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await saveCountLine(deps(), saul, id, line);
    await submitCount(deps(), saul, id);
    expect((await getCount(deps(), saul, id)).lines.map((row) => row.system)).toEqual([null]);
    expect((await getCount(deps(), admin, id)).lines.map((row) => row.system)).toEqual(["0.000"]);
    await expect(saveCountLine(deps(), saul, id, line)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(approveCount(deps(), saul, id, { reason: "Listo para aprobar" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("allows one count at a time per warehouse; it can be sent back, corrected or cancelled", async () => {
    const { ids, saul, warehouseId } = await setup();
    const { id } = await openCount(deps(), admin, { warehouseId, countDate: "2026-11-30" });
    await expect(openCount(deps(), admin, { warehouseId, countDate: "2026-12-01" })).rejects.toMatchObject({
      details: { fieldErrors: { warehouseId: ["Ese almacén ya tiene un conteo sin aprobar."] } },
    });
    await saveCountLine(deps(), saul, id, { presentationId: ids.fulvin, lotCode: "F-22", quantity: "5" });
    await submitCount(deps(), saul, id);
    await reopenCount(deps(), admin, id);
    const reopened = await getCount(deps(), admin, id);
    expect(reopened).toMatchObject({ status: "open" });
    expect(reopened.lines.map((row) => row.system)).toEqual([null]);
    await removeCountLine(deps(), saul, id, reopened.lines[0]!.id);
    await cancelCount(deps(), admin, id, { reason: "Se abrió por error" });
    expect((await listCounts(deps(), saul)).map((count) => [count.status, count.isOpening])).toEqual([
      ["cancelled", false],
    ]);
    const next = await openCount(deps(), admin, { warehouseId, countDate: "2026-12-01" });
    // A cancelled count leaves the warehouse without opening stock, so the next one still is.
    expect((await getCount(deps(), admin, next.id)).isOpening).toBe(true);
  });
});
