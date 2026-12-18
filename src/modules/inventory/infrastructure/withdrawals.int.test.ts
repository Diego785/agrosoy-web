import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import { Quantity } from "@/shared/domain/quantity";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { postStock } from "../application/stock-service";
import { createWarehouse } from "../application/warehouse-use-cases";
import {
  confirmWithdrawal,
  getWithdrawal,
  listWithdrawals,
  recordWithdrawal,
  voidWithdrawal,
  type WithdrawalDeps,
} from "../application/withdrawal-use-cases";
import { lotRecord, stockPosting, type StockLocation } from "../domain/stock";
import { drizzleLotRepository, drizzleStockLedger } from "./drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "./drizzle-warehouse-repository";
import { drizzleWithdrawalRepository } from "./drizzle-withdrawal-repository";
import { inventoryLookups } from "./inventory-lookups";
import { stockCounts } from "./inventory.tables";

const admin = actorWithRole("admin");

const deps = (): WithdrawalDeps => ({
  withdrawals: drizzleWithdrawalRepository(testDb),
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => "2026-11-26",
});

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

/** Cuatro Cañadas, kept by Saúl, with 100 L of Fulvin in lot F-22; Favio sells for it. */
async function setup() {
  const ids = await seedNoteFixtures();
  const saul = await user("Saul Avila", "warehouse_keeper");
  const favio = await user("Favio Anez", "sales_technician");
  const { id: warehouseId } = await createWarehouse(
    { warehouses: deps().warehouses, lookups: deps().lookups, stock: deps().stock, audit: deps().audit },
    admin,
    { name: "Cuatro Cañadas", keeperId: saul.id },
  );
  const lotId = (
    await drizzleLotRepository(testDb).findOrCreate(
      lotRecord({ presentationId: ids.fulvin, code: "F-22" }),
      admin.id,
    )
  ).id;
  await postStock(
    deps().stock,
    [
      stockPosting({
        location: { warehouseId },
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
    direction: "out",
    warehouseId,
    withdrawalDate: "2026-11-25",
    lines: [{ presentationId: ids.fulvin, lotId, quantity: "40" }],
    ...overrides,
  });
  return { ids, saul, favio, warehouseId, lotId, input };
}

const held = async (location: StockLocation, lotId: string) =>
  (await drizzleStockLedger(testDb).quantityAt(location, lotId)).toDecimalString();

describe("withdrawals (D44)", () => {
  it("moves the product to the technician at once, and the warehouse's keeper confirms it", async () => {
    const { favio, saul, warehouseId, lotId, input } = await setup();
    const other = await user("Hugo Vaca", "warehouse_keeper");
    // A technician records their own, whoever the form names.
    const { id } = await recordWithdrawal(deps(), favio, input({ technicianId: other.id }));
    expect(await held({ warehouseId }, lotId)).toBe("60.000");
    expect(await held({ technicianId: favio.id }, lotId)).toBe("40.000");
    expect(await getWithdrawal(deps(), saul, id)).toMatchObject({
      direction: "out",
      status: "recorded",
      technician: { id: favio.id },
      lines: [{ lot: { code: "F-22" }, quantity: "40.000" }],
    });

    await expect(confirmWithdrawal(deps(), other, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await confirmWithdrawal(deps(), saul, id);
    expect((await listWithdrawals(deps(), favio, { status: "recorded" })).map((row) => row.id)).toEqual([]);
    await expect(confirmWithdrawal(deps(), saul, id)).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("lets the keeper record for a technician, and never takes more than there is", async () => {
    const { favio, saul, input, ids, lotId } = await setup();
    await expect(recordWithdrawal(deps(), saul, input())).rejects.toMatchObject({
      details: { fieldErrors: { technicianId: ["Elige el técnico."] } },
    });
    await expect(
      recordWithdrawal(
        deps(),
        saul,
        input({ technicianId: favio.id, lines: [{ presentationId: ids.fulvin, lotId, quantity: "120" }] }),
      ),
    ).rejects.toMatchObject({ details: { fieldErrors: { "lines.0.quantity": ["Hay 100 en el almacén."] } } });
    await expect(
      recordWithdrawal(
        deps(),
        saul,
        input({ technicianId: favio.id, lines: [{ presentationId: ids.energy, lotId, quantity: "1" }] }),
      ),
    ).rejects.toMatchObject({
      details: { fieldErrors: { "lines.0.lotId": ["Ese lote no es de este producto."] } },
    });
    await recordWithdrawal(deps(), saul, input({ technicianId: favio.id }));
  });

  it("never dates a withdrawal before the warehouse's opening stock", async () => {
    const { favio, warehouseId, input } = await setup();
    // Before any count there is no opening to hold it to.
    await recordWithdrawal(deps(), favio, input({ withdrawalDate: "2026-11-18" }));
    await testDb.insert(stockCounts).values({
      warehouseId,
      countDate: "2026-11-20",
      status: "approved",
      isOpening: true,
      reason: "Conteo de inicio",
      openedBy: admin.id,
    });

    await expect(
      recordWithdrawal(deps(), favio, input({ withdrawalDate: "2026-11-19" })),
    ).rejects.toMatchObject({
      details: {
        fieldErrors: {
          withdrawalDate: [
            "El stock inicial de este almacén es del 20/11/2026: el retiro no puede ser anterior.",
          ],
        },
      },
    });
    await recordWithdrawal(deps(), favio, input({ withdrawalDate: "2026-11-20" }));
  });

  it("brings back what was not sold, and a void puts the stock back where it was", async () => {
    const { favio, saul, warehouseId, lotId, input } = await setup();
    const out = await recordWithdrawal(deps(), favio, input());
    const back = await recordWithdrawal(
      deps(),
      favio,
      input({ direction: "back", lines: [{ ...input().lines[0]!, quantity: "15" }] }),
    );
    expect(await held({ warehouseId }, lotId)).toBe("75.000");
    expect(await held({ technicianId: favio.id }, lotId)).toBe("25.000");
    await expect(
      recordWithdrawal(
        deps(),
        favio,
        input({ direction: "back", lines: [{ ...input().lines[0]!, quantity: "30" }] }),
      ),
    ).rejects.toMatchObject({
      details: { fieldErrors: { "lines.0.quantity": ["Hay 25 en manos del técnico."] } },
    });

    await voidWithdrawal(deps(), favio, back.id, { reason: "Se registró dos veces" });
    expect(await held({ technicianId: favio.id }, lotId)).toBe("40.000");
    await confirmWithdrawal(deps(), saul, out.id);
    // Once confirmed, only administration voids it.
    await expect(
      voidWithdrawal(deps(), favio, out.id, { reason: "Error de cantidad" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await voidWithdrawal(deps(), admin, out.id, { reason: "Error de cantidad" });
    expect(await held({ warehouseId }, lotId)).toBe("100.000");
    expect(await held({ technicianId: favio.id }, lotId)).toBe("0.000");
  });
});
