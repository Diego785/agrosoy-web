import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { listInTransit } from "../application/stock-queries";
import { postStock } from "../application/stock-service";
import {
  getTransfer,
  listTransfers,
  receiveTransfer,
  shipTransfer,
  voidTransfer,
  type TransferDeps,
} from "../application/transfer-use-cases";
import { createWarehouse } from "../application/warehouse-use-cases";
import { isOverdue } from "../domain/transfer";
import { lotRecord, stockPosting } from "../domain/stock";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleStockReader } from "./drizzle-stock-reader";
import { drizzleTransferRepository } from "./drizzle-transfer-repository";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { inventoryLookups } from "./inventory-lookups";

const admin = actorWithRole("admin");

const deps = (): TransferDeps => ({
  transfers: drizzleTransferRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => "2026-11-27",
});

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

/** Cuatro Cañadas (Saúl) holds 100 L of Fulvin in lot F-22; San Pedro is kept by Hugo. */
async function setup() {
  const ids = await seedNoteFixtures();
  const saul = await user("Saul Avila", "warehouse_keeper");
  const hugo = await user("Hugo Vaca", "warehouse_keeper");
  const warehouseDeps = {
    warehouses: drizzleWarehouseRepository(testDb),
    lookups: inventoryLookups(testDb),
    stock: drizzleStockLedger(testDb),
    audit: drizzleAuditTrail(testDb),
  };
  const { id: east } = await createWarehouse(warehouseDeps, admin, {
    name: "Cuatro Cañadas",
    keeperId: saul.id,
  });
  const { id: north } = await createWarehouse(warehouseDeps, admin, { name: "San Pedro", keeperId: hugo.id });
  const lotId = (
    await drizzleLotRepository(testDb).findOrCreate(
      lotRecord({ presentationId: ids.fulvin, code: "F-22" }),
      admin.id,
    )
  ).id;
  await postStock(
    drizzleStockLedger(testDb),
    [
      stockPosting({
        location: { warehouseId: east },
        lotId,
        date: "2026-11-20",
        kind: "opening",
        quantity: Quantity.parse("100"),
        direction: "in",
        source: { type: "stock_count", id: crypto.randomUUID() },
      }),
    ],
    admin.id,
  );
  const input = (overrides: object = {}) => ({
    fromWarehouseId: east,
    toWarehouseId: north,
    shippedOn: "2026-11-23",
    lines: [{ presentationId: ids.fulvin, lotId, quantity: "40" }],
    ...overrides,
  });
  return { ids, saul, hugo, east, north, lotId, input };
}

const held = async (warehouseId: string, lotId: string) =>
  (await drizzleStockLedger(testDb).warehouseQuantity(warehouseId, lotId)).toDecimalString();

describe("warehouse transfers (proposal, section 7)", () => {
  it("leaves the origin when shipped, travels, and enters the destination when received", async () => {
    const { saul, hugo, east, north, lotId, input } = await setup();
    const { id } = await shipTransfer(deps(), saul, input());
    expect(await held(east, lotId)).toBe("60.000");
    expect(await held(north, lotId)).toBe("0.000");
    const reader = { reader: drizzleStockReader(testDb) };
    expect(
      (await listInTransit(reader, hugo)).map((row) => [row.from.name, row.to.name, row.quantity]),
    ).toEqual([["Cuatro Cañadas", "San Pedro", "40.000"]]);
    const shipped = await getTransfer(deps(), hugo, id);
    expect(isOverdue(shipped, "2026-11-26")).toBe(false);
    expect(isOverdue(shipped, "2026-11-27")).toBe(true);

    await receiveTransfer(deps(), hugo, id, {
      receivedOn: "2026-11-24",
      lines: [{ lineId: shipped.lines[0]!.id, received: "40" }],
    });
    expect(await held(north, lotId)).toBe("40.000");
    expect(await listInTransit(reader, hugo)).toEqual([]);
    expect(await getTransfer(deps(), hugo, id)).toMatchObject({
      status: "received",
      receivedOn: "2026-11-24",
    });
  });

  it("records what didn't arrive as a difference", async () => {
    const { saul, hugo, north, lotId, input } = await setup();
    const { id } = await shipTransfer(deps(), saul, input());
    const lineId = (await getTransfer(deps(), hugo, id)).lines[0]!.id;
    await expect(
      receiveTransfer(deps(), hugo, id, { receivedOn: "2026-11-24", lines: [{ lineId, received: "41" }] }),
    ).rejects.toMatchObject({
      details: { fieldErrors: { "lines.0.received": ["No puede llegar más de lo que salió."] } },
    });
    await receiveTransfer(deps(), hugo, id, {
      receivedOn: "2026-11-24",
      note: "Un bidón llegó roto",
      lines: [{ lineId, received: "35" }],
    });
    expect(await held(north, lotId)).toBe("35.000");
    const [listed] = await listTransfers(deps(), admin, {});
    expect(listed).toMatchObject({ status: "received", hasDifferences: true });
    expect((await getTransfer(deps(), admin, id)).receiptNote).toBe("Un bidón llegó roto");
  });

  it("is shipped by the origin's keeper and received by the destination's", async () => {
    const { saul, hugo, input, ids, lotId } = await setup();
    await expect(shipTransfer(deps(), hugo, input())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      shipTransfer(deps(), saul, input({ lines: [{ presentationId: ids.fulvin, lotId, quantity: "150" }] })),
    ).rejects.toMatchObject({
      details: { fieldErrors: { "lines.0.quantity": ["Hay 100 en el almacén."] } },
    });
    await expect(
      shipTransfer(deps(), saul, input({ toWarehouseId: input().fromWarehouseId })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const { id } = await shipTransfer(deps(), saul, input());
    const lineId = (await getTransfer(deps(), saul, id)).lines[0]!.id;
    await expect(
      receiveTransfer(deps(), saul, id, { receivedOn: "2026-11-24", lines: [{ lineId, received: "40" }] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is voided while in transit, and the product is back in the origin", async () => {
    const { saul, hugo, east, lotId, input } = await setup();
    const { id } = await shipTransfer(deps(), saul, input());
    await voidTransfer(deps(), saul, id, { reason: "Se envió al almacén equivocado" });
    expect(await held(east, lotId)).toBe("100.000");
    const second = await shipTransfer(deps(), saul, input());
    const lineId = (await getTransfer(deps(), hugo, second.id)).lines[0]!.id;
    await receiveTransfer(deps(), hugo, second.id, {
      receivedOn: "2026-11-24",
      lines: [{ lineId, received: "40" }],
    });
    await expect(
      voidTransfer(deps(), admin, second.id, { reason: "Ya llegó, no se anula" }),
    ).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
  });
});
