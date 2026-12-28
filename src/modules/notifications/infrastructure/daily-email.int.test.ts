import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { draftInput, noteDeps, seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { setStockMinimum } from "@/modules/inventory/application/minimum-use-cases";
import { recordPurchase, createSupplier } from "@/modules/inventory/application/purchase-use-cases";
import { shipTransfer } from "@/modules/inventory/application/transfer-use-cases";
import { createWarehouse } from "@/modules/inventory/application/warehouse-use-cases";
import { lotRecord } from "@/modules/inventory/domain/stock";
import { drizzleStockMinimumRepository } from "@/modules/inventory/infrastructure/drizzle-minimum-repository";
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
import { inventoryLookups } from "@/modules/inventory/infrastructure/inventory-lookups";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { confirmNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote } from "@/modules/sales/application/note-use-cases";
import type { Role } from "@/shared/domain/role";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { Digest } from "../domain/daily-email";
import { emailOverview, sendDailyEmails, sendTestEmail } from "../application/email-use-cases";
import type { EmailMessage, Mailer, NotificationDeps } from "../application/notification-ports";
import { digestRenderer } from "../presentation/digest-email";
import { drizzleEmailLog } from "./drizzle-email-log";
import { drizzleRecipientDirectory } from "./drizzle-recipient-directory";
import {
  drizzleLegalCaseRepository,
  drizzleLegalLookups,
} from "@/modules/legal-collection/infrastructure/drizzle-legal-repository";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";

const admin = actorWithRole("admin");
const TODAY = "2026-12-02";
/** 7:30 and 6:30 in Bolivia on 2 December. */
const AFTER_SEVEN = new Date("2026-12-02T11:30:00Z");
const BEFORE_SEVEN = new Date("2026-12-02T10:30:00Z");

const inventory = {
  warehouses: drizzleWarehouseRepository(testDb),
  lots: drizzleLotRepository(testDb),
  stock: drizzleStockLedger(testDb),
  lookups: inventoryLookups(testDb),
  audit: drizzleAuditTrail(testDb),
  suppliers: drizzleSupplierRepository(testDb),
  purchases: drizzlePurchaseRepository(testDb),
  transfers: drizzleTransferRepository(testDb),
  minimums: drizzleStockMinimumRepository(testDb),
  today: () => TODAY,
};

/** An SMTP account that keeps what it was given, and refuses the addresses listed. */
function fakeMailer(refused: string[] = []): Mailer & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return {
    from: "avisos@agrosoil.test",
    sent,
    async send(message) {
      if (refused.includes(message.to)) throw new Error("550 Mailbox unavailable");
      sent.push(message);
    },
  };
}

function notificationDeps(
  mailer: Mailer | null,
  { statementsToday = TODAY }: { statementsToday?: string } = {},
): NotificationDeps & { digests: Map<string, Digest> } {
  const digests = new Map<string, Digest>();
  const render = digestRenderer("https://agrosoil.test/");
  return {
    digests,
    recipients: drizzleRecipientDirectory(testDb),
    mailer,
    log: drizzleEmailLog(testDb),
    render: (digest, recipient, options) => {
      digests.set(recipient.email, digest);
      return render(digest, recipient, options);
    },
    inventory: {
      warehouses: inventory.warehouses,
      reader: drizzleStockReader(testDb),
      minimums: inventory.minimums,
      transfers: inventory.transfers,
    },
    statements: { statements: drizzleStatementReader(testDb), today: () => statementsToday },
    legal: {
      cases: drizzleLegalCaseRepository(testDb),
      lookups: drizzleLegalLookups(testDb),
      settings: drizzleSettingsStore(testDb),
      today: () => TODAY,
    },
    today: () => TODAY,
  };
}

async function user(name: string, role: Role, email?: string) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role, email }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

/**
 * Cuatro Cañadas, kept by Saúl, holds a lot of Fulvin that expires on 20 December, below its
 * minimum, and waits for 4-energy that left San Pedro a week ago. San Pedro has no keeper, so it is
 * administration's: its lot of 4-energy expires on 10 December. Favio, a technician, has nothing
 * waiting; Marco keeps a warehouse but has no real email.
 */
async function stocked() {
  const ids = await seedNoteFixtures();
  const office = await user("Lucía Rojas", "admin", "lucia@agrosoil.test");
  const saul = await user("Saúl Ávila", "warehouse_keeper", "saul@agrosoil.test");
  await user("Favio Añez", "sales_technician", "favio@agrosoil.test");
  const marco = await user("Marco Vaca", "warehouse_keeper");
  const { id: east } = await createWarehouse(inventory, admin, {
    name: "Cuatro Cañadas",
    keeperId: saul.id,
  });
  const { id: north } = await createWarehouse(inventory, admin, { name: "San Pedro" });
  await createWarehouse(inventory, admin, { name: "Okinawa", keeperId: marco.id });

  const { id: supplierId } = await createSupplier(inventory, admin, { name: "Jisa Agro S.A." });
  const buy = (warehouseId: string, lines: object[]) =>
    recordPurchase(inventory, admin, {
      supplierId,
      warehouseId,
      terms: "cash",
      exchangeRate: "6.96",
      purchaseDate: "2026-11-20",
      lines,
    });
  await buy(east, [
    {
      presentationId: ids.fulvin,
      lotCode: "F-31",
      expiresOn: "2026-12-20",
      quantity: "200",
      unitPrice: "7.80",
    },
    {
      presentationId: ids.fulvin,
      lotCode: "F-40",
      expiresOn: "2028-05-31",
      quantity: "100",
      unitPrice: "7.50",
    },
  ]);
  await buy(north, [
    { presentationId: ids.energy, lotCode: "E-7", expiresOn: "2026-12-10", quantity: "24", unitPrice: "3" },
  ]);
  await setStockMinimum(inventory, admin, { warehouseId: east, presentationId: ids.fulvin, minimum: "400" });
  const { id: lotId } = await inventory.lots.findOrCreate(
    lotRecord({ presentationId: ids.energy, code: "E-7" }),
    admin.id,
  );
  await shipTransfer(inventory, admin, {
    fromWarehouseId: north,
    toWarehouseId: east,
    shippedOn: "2026-11-25",
    lines: [{ presentationId: ids.energy, lotId, quantity: "4" }],
  });
  return { ids, office, saul };
}

describe("daily emails", () => {
  it("sends each person what waits for them, and nobody else anything", async () => {
    await stocked();
    const mailer = fakeMailer();
    const deps = notificationDeps(mailer);

    expect(await sendDailyEmails(deps, AFTER_SEVEN)).toEqual({ runDate: TODAY, sent: 2, failed: 0 });

    expect(mailer.sent.map((message) => message.to).toSorted()).toEqual([
      "lucia@agrosoil.test",
      "saul@agrosoil.test",
    ]);
    const saul = deps.digests.get("saul@agrosoil.test")!;
    expect(saul.expiringLots).toMatchObject([
      { warehouse: { name: "Cuatro Cañadas" }, lotCode: "F-31", days: 18, quantity: "200.000" },
    ]);
    expect(saul.belowMinimum).toMatchObject([
      { warehouse: { name: "Cuatro Cañadas" }, minimum: "400.000", held: "300.000" },
    ]);
    expect(saul.transfersToReceive).toMatchObject([
      { from: { name: "San Pedro" }, to: { name: "Cuatro Cañadas" }, days: 7, lineCount: 1 },
    ]);
    expect(saul.lateTransfers).toEqual([]);
    expect(saul.overdueCustomers).toEqual([]);

    // San Pedro has no keeper, so its lot is administration's; the late transfer goes to Saúl's.
    const office = deps.digests.get("lucia@agrosoil.test")!;
    expect(office.expiringLots).toMatchObject([
      { warehouse: { name: "San Pedro" }, lotCode: "E-7", days: 8 },
    ]);
    expect(office.transfersToReceive).toEqual([]);
    expect(office.lateTransfers).toMatchObject([{ to: { name: "Cuatro Cañadas" }, days: 7 }]);

    const email = mailer.sent.find((message) => message.to === "saul@agrosoil.test")!;
    expect(email.subject).toBe(
      "Agrosoil · 1 lote vencido o por vencer, 1 producto bajo el mínimo y 1 traspaso por recibir",
    );
    expect(email.text).toContain("Hola, Saúl:");
    expect(email.text).toContain("Fulvin 40-22 · 20 L, lote F-31: vence el 20/12/2026 (en 18 días)");
    expect(email.text).toMatch(/Recibir el traspaso: https:\/\/agrosoil\.test\/inventory\/transfers\/[\w-]+/);

    const { emails } = await emailOverview(deps, admin);
    expect(emails.map((sent) => [sent.kind, sent.toAddress, sent.status]).toSorted()).toEqual([
      ["daily", "lucia@agrosoil.test", "sent"],
      ["daily", "saul@agrosoil.test", "sent"],
    ]);
  });

  it("gives whoever collects the customers past due, the largest first", async () => {
    const ids = await seedNoteFixtures();
    await user("Lucía Rojas", "admin", "lucia@agrosoil.test");
    await user("Favio Añez", "sales_technician", "favio@agrosoil.test");
    for (const [customerId, propertyId, quantity] of [
      [ids.customerId, ids.propertyId, "200"],
      [ids.otherId, ids.foreignPropertyId, "300"],
    ] as const) {
      const { id } = await createDraftNote(
        noteDeps(),
        admin,
        draftInput(ids, {
          customerId,
          propertyId,
          lines: [{ presentationId: ids.fulvin, quantity, unitPrice: "11", freeOfCharge: "" }],
        }),
      );
      await confirmNote(noteDeps(), admin, id, { paperNumber: "" });
    }
    const mailer = fakeMailer();

    // Summer debt falls due on 31 May: nothing is overdue in December.
    expect(await sendDailyEmails(notificationDeps(mailer), AFTER_SEVEN)).toEqual({
      runDate: TODAY,
      sent: 0,
      failed: 0,
    });

    await testDb.$client.query("truncate daily_email_runs");
    const june = notificationDeps(mailer, { statementsToday: "2027-06-15" });
    await sendDailyEmails(june, AFTER_SEVEN);
    expect(mailer.sent.map((message) => message.to)).toEqual(["lucia@agrosoil.test"]);
    expect(june.digests.get("lucia@agrosoil.test")!.overdueCustomers).toMatchObject([
      { name: "Tito Cruz", overdue: "3300.00" },
      { name: "Roberto Mamani", overdue: "2200.00" },
    ]);
    expect(mailer.sent[0]!.text).toContain("Tito Cruz: US$ 3.300,00");
  });

  it("sends nothing before 7:00, without an account, or twice in a day", async () => {
    await stocked();
    const mailer = fakeMailer();

    expect(await sendDailyEmails(notificationDeps(mailer), BEFORE_SEVEN)).toBeNull();
    expect(await sendDailyEmails(notificationDeps(null), AFTER_SEVEN)).toBeNull();
    expect(mailer.sent).toEqual([]);

    await sendDailyEmails(notificationDeps(mailer), AFTER_SEVEN);
    expect(await sendDailyEmails(notificationDeps(mailer), AFTER_SEVEN)).toBeNull();
    // A server that restarted before marking the day finished still finds each email written down.
    await testDb.$client.query("truncate daily_email_runs");
    expect(await sendDailyEmails(notificationDeps(mailer), AFTER_SEVEN)).toEqual({
      runDate: TODAY,
      sent: 0,
      failed: 0,
    });
    expect(mailer.sent).toHaveLength(2);
  });

  it("records an email the server refused and doesn't try it again that day", async () => {
    await stocked();
    const mailer = fakeMailer(["saul@agrosoil.test"]);

    expect(await sendDailyEmails(notificationDeps(mailer), AFTER_SEVEN)).toEqual({
      runDate: TODAY,
      sent: 1,
      failed: 1,
    });
    await testDb.$client.query("truncate daily_email_runs");
    await sendDailyEmails(notificationDeps(fakeMailer()), AFTER_SEVEN);

    const { emails } = await emailOverview(notificationDeps(mailer), admin);
    expect(emails.find((sent) => sent.toAddress === "saul@agrosoil.test")).toMatchObject({
      status: "failed",
      error: "550 Mailbox unavailable",
      subject: expect.stringContaining("traspaso por recibir"),
    });
    expect(emails).toHaveLength(2);
  });
});

describe("test email", () => {
  it("sends administration its own email of today, marked as a test", async () => {
    const { office } = await stocked();
    const mailer = fakeMailer();
    const deps = notificationDeps(mailer);

    expect(await sendTestEmail(deps, office)).toEqual({ to: "lucia@agrosoil.test", sent: true });
    expect(mailer.sent[0]!.subject).toBe(
      "Prueba · Agrosoil · 1 lote vencido o por vencer y 1 traspaso demorado",
    );
    expect(mailer.sent[0]!.text).toContain("Esta es una prueba");
    // A test doesn't use up the day's email.
    expect(await sendDailyEmails(deps, AFTER_SEVEN)).toMatchObject({ sent: 2 });
    const { emails } = await emailOverview(deps, office);
    expect(emails.filter((sent) => sent.kind === "test")).toMatchObject([
      { toAddress: "lucia@agrosoil.test", status: "sent", userName: "Lucía Rojas" },
    ]);
  });

  it("says so when there is no account or the user has no real email, and is only administration's", async () => {
    const { saul } = await stocked();
    const noEmail = await user("Ana Suárez", "manager");

    await expect(sendTestEmail(notificationDeps(null), admin)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { root: ["El servidor no tiene una cuenta de correo configurada."] } },
    });
    await expect(sendTestEmail(notificationDeps(fakeMailer()), noEmail)).rejects.toMatchObject({
      details: { fieldErrors: { root: ["Tu usuario no tiene un correo real. Agrégalo en Usuarios."] } },
    });
    await expect(sendTestEmail(notificationDeps(fakeMailer()), saul)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("tells a person with nothing waiting that the account works", async () => {
    await seedNoteFixtures();
    const office = await user("Lucía Rojas", "admin", "lucia@agrosoil.test");
    const mailer = fakeMailer();

    await sendTestEmail(notificationDeps(mailer), office);
    expect(mailer.sent[0]).toMatchObject({ subject: "Agrosoil · Correo de prueba" });
    expect(mailer.sent[0]!.text).toContain("La cuenta de correo funciona.");
  });
});
