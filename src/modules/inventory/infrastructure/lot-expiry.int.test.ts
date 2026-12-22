import { desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { correctLotExpiry, type LotDeps } from "../application/lot-use-cases";
import { lotRecord } from "../domain/stock";
import { drizzleLotRepository } from "./drizzle-stock-ledger";
import { drizzleStockReader } from "./drizzle-stock-reader";
import { stockMovements } from "./inventory.tables";

const admin = actorWithRole("admin");
const deps = (): LotDeps => ({
  lots: drizzleLotRepository(testDb),
  reader: drizzleStockReader(testDb),
  audit: drizzleAuditTrail(testDb),
});

async function expiredLot() {
  const ids = await seedNoteFixtures();
  return drizzleLotRepository(testDb).findOrCreate(
    lotRecord({ presentationId: ids.fulvin, code: "F-22", expiresOn: "2025-08-31" }),
    admin.id,
  );
}

const reason = "Fecha mal anotada en el conteo inicial";

describe("correcting a lot's expiry (D71)", () => {
  it("replaces the date, moves no stock and keeps both dates and the reason in the change log", async () => {
    const lot = await expiredLot();
    await correctLotExpiry(deps(), actorWithRole("manager"), {
      lotId: lot.id,
      expiresOn: "2027-08-31",
      reason,
    });

    expect((await deps().lots.findById(lot.id))?.expiresOn).toBe("2027-08-31");
    expect(await testDb.select().from(stockMovements)).toHaveLength(0);
    const [entry] = await testDb
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "inventory.correct_lot_expiry"))
      .orderBy(desc(auditLog.occurredAt));
    expect(entry).toMatchObject({
      entityId: lot.id,
      payload: {
        name: expect.stringContaining(`lote F-22: de 31/08/2025 a 31/08/2027. Motivo: ${reason}`),
        previous: "2025-08-31",
        expiresOn: "2027-08-31",
        reason,
      },
    });
  });

  it("clears the date of a lot that has none", async () => {
    const lot = await expiredLot();
    await correctLotExpiry(deps(), admin, { lotId: lot.id, expiresOn: "", reason });
    expect((await deps().lots.findById(lot.id))?.expiresOn).toBeNull();
  });

  it("asks for a reason and a different date, and is only for who manages the inventory", async () => {
    const lot = await expiredLot();
    const input = { lotId: lot.id, expiresOn: "2027-08-31", reason };
    await expect(correctLotExpiry(deps(), admin, { ...input, reason: "" })).rejects.toMatchObject({
      details: { fieldErrors: { reason: [expect.any(String)] } },
    });
    await expect(
      correctLotExpiry(deps(), admin, { ...input, expiresOn: "2025-08-31" }),
    ).rejects.toMatchObject({ details: { fieldErrors: { expiresOn: [expect.any(String)] } } });
    await expect(
      correctLotExpiry(deps(), admin, { ...input, lotId: crypto.randomUUID() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const role of ["warehouse_keeper", "sales_technician"] as const) {
      await expect(correctLotExpiry(deps(), actorWithRole(role), input)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
    expect((await deps().lots.findById(lot.id))?.expiresOn).toBe("2025-08-31");
  });
});
