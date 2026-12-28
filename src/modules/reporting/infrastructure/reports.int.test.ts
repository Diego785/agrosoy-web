import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import {
  collectionDeps,
  draftInput,
  legalDeps,
  noteDeps,
  seedNoteFixtures,
  type NoteFixtures,
} from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { updateProductLine } from "@/modules/catalog/application/product-line-use-cases";
import { drizzleProductLineRepository } from "@/modules/catalog/infrastructure/drizzle-product-line-repository";
import { recordPayment } from "@/modules/collections/application/collection-use-cases";
import { customers, zones } from "@/modules/customers/infrastructure/customers.tables";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { openLegalCase } from "@/modules/legal-collection/application/legal-use-cases";
import { customerStatement, portfolioStatement } from "@/modules/receivables/application/statement-use-cases";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { registerReturn, registerTransfer } from "@/modules/sales/application/note-follow-ups";
import { confirmNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote, getNote } from "@/modules/sales/application/note-use-cases";
import { income } from "../application/income-report";
import { legalCollectedReport, legalCollectionReport } from "../application/legal-collection-report";
import { customerStatus, receivables, zonesAndTechnicians } from "../application/receivables-reports";
import { bonusesAndSamples, returnsAndTransfers, salesByProduct } from "../application/sales-line-reports";
import { technicianSummary } from "../application/technician-summary";
import { drizzleReportReader } from "./drizzle-report-reader";

const admin = actorWithRole("admin");
const deps = {
  reports: drizzleReportReader(testDb),
  statements: drizzleStatementReader(testDb),
  today: () => "2026-11-05",
};

async function technicianNamed(name: string) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase(), role: "sales_technician" }),
    "temporary-password",
  );
  return actorWithRole("sales_technician", id, name);
}

async function confirmed(ids: NoteFixtures, overrides: Record<string, unknown>) {
  const { id } = await createDraftNote(noteDeps(), admin, draftInput(ids, overrides));
  // A cash note is paid as it is confirmed.
  const payment = overrides.paymentTerms === "cash" ? { currency: "USD", method: "cash" } : undefined;
  await confirmNote(noteDeps(), admin, id, { paperNumber: "", payment });
  return id;
}

/**
 * Favio sold Roberto US$ 2.200 of Fulvin on credit, with two free samples, of which 50 L (US$ 550)
 * came back, and Tito US$ 250 of 4-energy, an agrochemical, in cash. Saúl sold Roberto US$ 2.200 of
 * Fulvin on credit, with two 4-energy as a bonus worth US$ 62,50 each. Roberto then paid US$ 3.000,
 * which settles the oldest debt first: Favio's.
 */
async function seedSales() {
  const ids = await seedNoteFixtures();
  const favio = await technicianNamed("Favio");
  const saul = await technicianNamed("Saul");
  const credit = await confirmed(ids, { noteDate: "2026-10-20", technicianId: favio.id });
  await confirmed(ids, {
    noteDate: "2026-10-21",
    technicianId: favio.id,
    customerId: ids.otherId,
    propertyId: ids.foreignPropertyId,
    paymentTerms: "cash",
    lines: [{ presentationId: ids.energy, quantity: "4", unitPrice: "62.5", freeOfCharge: "" }],
  });
  await confirmed(ids, {
    noteDate: "2026-10-26",
    technicianId: saul.id,
    lines: [
      { presentationId: ids.fulvin, quantity: "200", unitPrice: "11", freeOfCharge: "" },
      { presentationId: ids.energy, quantity: "2", unitPrice: "62.5", freeOfCharge: "bonus" },
    ],
  });
  const note = await getNote(noteDeps(), admin, credit);
  await registerReturn(noteDeps(), admin, {
    customerId: note.customer.id,
    campaignId: note.campaign.id,
    noteDate: "2026-10-28",
    receiverName: "Juan Mamani",
    paperNumber: "",
    lines: [{ originalLineId: note.lines[0]!.id, quantity: "50" }],
  });
  await recordPayment(collectionDeps(), admin, {
    customerId: ids.customerId,
    paymentDate: "2026-11-01",
    amount: "3000",
    exchangeRate: "6.96",
    currency: "USD",
    method: "transfer",
    target: "oldest_debt",
  });
  return { ids, favio, saul };
}

describe("technician summary (report 1)", () => {
  it("gives each technician their net sales, split by terms and line, what was collected and the debt", async () => {
    const { favio, saul } = await seedSales();

    const summary = await technicianSummary(deps, admin, {});

    expect(summary.rows).toMatchObject([
      {
        technicianName: "Favio",
        campaign: { season: "summer", year: 2026 },
        netSales: "1900.00",
        withoutAgrochemicals: "1650.00",
        cash: "250.00",
        credit: "1650.00",
        collected: "1900.00",
        collectedPerMille: 1000,
        debt: "0.00",
      },
      {
        technicianName: "Saul",
        netSales: "2200.00",
        withoutAgrochemicals: "2200.00",
        cash: "0.00",
        credit: "2200.00",
        collected: "1350.00",
        collectedPerMille: 614,
        debt: "850.00",
      },
    ]);
    expect(summary.rows.map((row) => row.technicianId)).toEqual([favio.id, saul.id]);
    expect(summary.totals).toEqual({
      netSales: "4100.00",
      withoutAgrochemicals: "3850.00",
      cash: "250.00",
      credit: "3850.00",
      collected: "3250.00",
      collectedPerMille: 793,
      debt: "850.00",
    });
  });

  it("leaves the lines marked as agrochemicals out, whatever their name (D70)", async () => {
    await seedSales();
    const catalog = { lines: drizzleProductLineRepository(testDb), audit: drizzleAuditTrail(testDb) };
    await updateProductLine(catalog, admin, "agrochemicals", { name: "Bioinsumos", isAgrochemical: false });
    await updateProductLine(catalog, admin, "fertilizers", { name: "Fertilizantes", isAgrochemical: true });

    const summary = await technicianSummary(deps, admin, {});
    expect(summary.rows.map((row) => row.withoutAgrochemicals)).toEqual(["250.00", "0.00"]);
    expect((await salesByProduct(deps, admin, {})).rows.map((row) => row.line)).toEqual([
      "Bioinsumos",
      "Fertilizantes",
    ]);
  });

  it("shows a technician only their own figures, whatever technician the address asks for (D62)", async () => {
    const { favio, saul } = await seedSales();

    const summary = await technicianSummary(deps, saul, { technician: favio.id });

    expect(summary.rows.map((row) => row.technicianName)).toEqual(["Saul"]);
    expect(summary.totals.netSales).toBe("2200.00");
  });

  it("is refused to whoever may not see reports", async () => {
    const keeper = actorWithRole("warehouse_keeper");
    await expect(
      technicianSummary(
        deps,
        { ...keeper, permissions: keeper.permissions.filter((p) => p !== "reports.view") },
        {},
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("receivables (report 2)", () => {
  it("lists what each customer still owes per campaign and technician, aged and overdue (D37, D46)", async () => {
    await seedSales();

    // After summer 2026 falls due (31 May 2027).
    const report = await receivables({ ...deps, today: () => "2027-06-15" }, admin, {});

    expect(report.rows).toEqual([
      {
        customerCode: expect.any(Number),
        customerName: "Roberto Mamani",
        zoneName: null,
        technicianName: "Saul",
        campaign: expect.objectContaining({ season: "summer", year: 2026 }),
        balance: "850.00",
        aging: { upTo30: "0.00", upTo60: "0.00", upTo90: "0.00", over90: "850.00" },
        overdue: "850.00",
      },
    ]);
  });

  it("ages the debt from today and shows nothing overdue before the due date", async () => {
    const { favio } = await seedSales();

    const report = await receivables(deps, admin, {});

    expect(report.totals).toEqual({
      balance: "850.00",
      aging: { upTo30: "850.00", upTo60: "0.00", upTo90: "0.00", over90: "0.00" },
      overdue: "0.00",
    });
    // Favio's sales are paid; a technician sees only their own.
    expect((await receivables(deps, favio, {})).rows).toEqual([]);
  });
});

describe("customer status (report 3)", () => {
  it("splits the customers who owe from those paid up, and filters by the customer's zone", async () => {
    const { ids } = await seedSales();

    const report = await customerStatus(deps, admin, {});

    expect(report.owing.rows).toMatchObject([
      {
        customerName: "Roberto Mamani",
        totals: { delivered: "4400.00", paid: "3000.00", returned: "550.00", balance: "850.00" },
        overdue: "0.00",
      },
    ]);
    expect(report.settled.rows).toMatchObject([
      { customerName: "Tito Cruz", totals: { delivered: "250.00", paid: "250.00", balance: "0.00" } },
    ]);

    const zone = await zoneFor(ids.customerId, "Norte");
    const inZone = await customerStatus(deps, admin, { zone });
    expect(inZone.owing.rows.map((row) => [row.customerName, row.zoneName])).toEqual([
      ["Roberto Mamani", "Norte"],
    ]);
    expect(inZone.settled.rows).toEqual([]);
  });
});

describe("income (report 4)", () => {
  it("adds up payments per week by method, with the bolivianos received or their equivalent (D39)", async () => {
    const { ids } = await seedSales();
    await recordPayment(collectionDeps(), admin, {
      customerId: ids.customerId,
      paymentDate: "2026-11-03",
      amount: "1000",
      exchangeRate: "6.96",
      currency: "BOB",
      method: "qr",
      target: "oldest_debt",
    });

    const report = await income(deps, admin, { period: "week" });

    expect(report.rows).toMatchObject([
      // Tito's cash note, paid in dollars: US$ 250 × 6,96.
      { periodStart: "2026-10-19", payments: 1, byMethod: { cash: "250.00" }, bolivianos: "1740.00" },
      { periodStart: "2026-10-26", payments: 1, byMethod: { transfer: "3000.00" }, bolivianos: "20880.00" },
      // Bs 1.000 is US$ 143,68; the Bs received stay exact.
      { periodStart: "2026-11-02", payments: 1, byMethod: { qr: "143.68" }, bolivianos: "1000.00" },
    ]);
    expect(report.totals).toMatchObject({ payments: 3, total: "3393.68", bolivianos: "23620.00" });
  });

  it("gives a technician the part of each payment that settled their sales (D46)", async () => {
    const { saul } = await seedSales();

    const report = await income(deps, saul, {});

    expect(report.rows).toEqual([
      {
        periodStart: "2026-11-01",
        payments: 1,
        byMethod: { cash: "0.00", transfer: "1350.00", qr: "0.00", in_kind: "0.00" },
        total: "1350.00",
        bolivianos: "9396.00",
      },
    ]);
  });
});

describe("sales by product (report 5)", () => {
  it("nets returns out of each presentation, in its unit, in liters and in dollars, without free lines", async () => {
    await seedSales();

    const report = await salesByProduct(deps, admin, {});

    expect(report.rows).toMatchObject([
      { productName: "4-energy", quantity: "4.000", liters: "1.000", kilos: null, amount: "250.00" },
      { productName: "Fulvin 40-22", quantity: "350.000", liters: "350.000", kilos: null, amount: "3850.00" },
    ]);
    expect(report.totals).toEqual({ liters: "351.000", kilos: "0.000", amount: "4100.00" });
  });
});

describe("zones and technicians (report 6)", () => {
  it("compares the zones customers are in today and each technician's own figures", async () => {
    const { ids } = await seedSales();
    await zoneFor(ids.customerId, "Norte");

    const report = await zonesAndTechnicians(deps, admin, {});

    expect(report.zones).toMatchObject([
      { name: "Norte", customers: 1, netSales: "3850.00", collected: "3000.00", debt: "850.00" },
      { name: null, customers: 1, netSales: "250.00", collected: "250.00", debt: "0.00" },
    ]);
    expect(report.technicians).toMatchObject([
      { name: "Favio", customers: 2, netSales: "1900.00", collectedPerMille: 1000 },
      { name: "Saul", customers: 1, netSales: "2200.00", collectedPerMille: 614 },
    ]);
    expect(report.totals).toMatchObject({ customers: 2, netSales: "4100.00", debt: "850.00" });
  });

  it("keeps one customer's credit out of another's debt, apart under A favor", async () => {
    const { ids } = await seedSales();
    await recordPayment(collectionDeps(), admin, {
      customerId: ids.otherId,
      paymentDate: "2026-11-02",
      amount: "100",
      exchangeRate: "6.96",
      currency: "USD",
      method: "cash",
      target: "oldest_debt",
    });

    const report = await zonesAndTechnicians(deps, admin, {});

    // Before, the totals said a debt of 750: the 850 owed less the other customer's 100.
    expect(report.totals).toMatchObject({ debt: "850.00", inFavor: "100.00", overdue: "0.00" });
    expect((await receivables(deps, admin, {})).totals.balance).toBe("850.00");
  });
});

describe("returns and transfers (report 7)", () => {
  it("lists returns, and transfers under the campaign they leave and the one they reach", async () => {
    const ids = await seedNoteFixtures();
    await createCampaign(
      { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
      admin,
      {
        season: "winter",
        year: 2026,
        startsOn: "2026-04-01",
        endsOn: "2026-09-30",
      },
    );
    const winterNote = await getNote(noteDeps(), admin, await confirmed(ids, { noteDate: "2026-05-10" }));
    await registerReturn(noteDeps(), admin, {
      customerId: ids.customerId,
      campaignId: winterNote.campaign.id,
      noteDate: "2026-06-01",
      receiverName: "Juan Mamani",
      paperNumber: "",
      lines: [{ originalLineId: winterNote.lines[0]!.id, quantity: "20" }],
    });
    await registerTransfer(noteDeps(), admin, {
      customerId: ids.customerId,
      campaignId: winterNote.campaign.id,
      noteDate: "2026-11-02",
      exchangeRate: "6.96",
      paperNumber: "",
      lines: [{ originalLineId: winterNote.lines[0]!.id, quantity: "100", unitPrice: "12.5" }],
    });

    const report = await returnsAndTransfers(deps, admin, {});

    expect(report.returns.rows).toMatchObject([
      { noteDate: "2026-06-01", quantity: "20.000", from: { season: "winter" }, to: null, amount: "220.00" },
    ]);
    expect(report.transfers.rows).toMatchObject([
      {
        noteDate: "2026-11-02",
        quantity: "100.000",
        from: { season: "winter" },
        to: { season: "summer" },
        amount: "1250.00",
      },
    ]);
    const summer = report.transfers.rows[0]!.to!.id;
    const inSummer = await returnsAndTransfers(deps, admin, { campaign: summer });
    expect([inSummer.returns.rows.length, inSummer.transfers.rows.length]).toEqual([0, 1]);
    const inWinter = await returnsAndTransfers(deps, admin, { campaign: winterNote.campaign.id });
    expect([inWinter.returns.rows.length, inWinter.transfers.rows.length]).toEqual([1, 1]);
  });
});

describe("bonuses and samples (report 8)", () => {
  it("lists free lines with their reason and commercial value (D41)", async () => {
    const { saul } = await seedSales();

    const report = await bonusesAndSamples(deps, admin, {});

    expect(report.rows).toMatchObject([
      {
        noteDate: "2026-10-20",
        technicianName: "Favio",
        reason: "sample",
        unitPrice: null,
        commercialValue: null,
      },
      { noteDate: "2026-10-26", technicianName: "Saul", reason: "bonus", commercialValue: "125.00" },
    ]);
    expect(report.totals).toEqual({ commercialValue: "125.00" });
    expect((await bonusesAndSamples(deps, saul, {})).rows.map((row) => row.reason)).toEqual(["bonus"]);
  });
});

/** Puts a customer in a new zone and returns its id. */
async function zoneFor(customerId: string, name: string) {
  const [zone] = await testDb
    .insert(zones)
    .values({ name, comparisonName: name.toLowerCase() })
    .returning({ id: zones.id });
  await testDb.update(customers).set({ zoneId: zone!.id }).where(eq(customers.id, customerId));
  return zone!.id;
}

describe("debt in the hands of the legal department (D74)", () => {
  /** What Roberto still owes of Saúl's sale, US$ 850, went to legal on 3 November; he paid 100 there. */
  async function seedLegal() {
    const seeded = await seedSales();
    const [campaign] = await drizzleCampaignRepository(testDb).list();
    await openLegalCase(legalDeps("2026-11-03"), admin, {
      customerId: seeded.ids.customerId,
      openedOn: "2026-11-03",
      campaigns: [{ campaignId: campaign!.id, interestFrom: "2026-11-03" }],
      newDebts: [],
      ratePercent: "3",
      exchangeRate: "6.96",
    });
    // Two days on US$ 850: 1,70 of interest, and the rest is capital.
    await recordPayment(collectionDeps("2026-11-05"), admin, {
      customerId: seeded.ids.customerId,
      paymentDate: "2026-11-05",
      amount: "100",
      exchangeRate: "6.96",
      currency: "USD",
      method: "transfer",
      target: "legal",
    });
    return seeded;
  }

  it("leaves the technician their sales and what was collected, and moves the debt to its own row", async () => {
    await seedLegal();
    const summary = await technicianSummary(deps, admin, {});
    expect(summary.rows).toMatchObject([
      { technicianName: "Favio", netSales: "1900.00", collected: "1900.00", debt: "0.00" },
      { technicianName: "Saul", netSales: "2200.00", collected: "1350.00", debt: "0.00" },
      { technicianName: "Cobranza legal", netSales: "0.00", collected: "100.00", debt: "751.70" },
    ]);
    expect((await receivables(deps, admin, {})).rows).toMatchObject([
      { customerName: "Roberto Mamani", technicianName: "Cobranza legal", balance: "751.70" },
    ]);
    const { technicians } = await zonesAndTechnicians(deps, admin, {});
    expect(technicians.map((row) => row.name)).toEqual(["Favio", "Saul", "Cobranza legal"]);
  });

  it("disappears from the technician's portfolio, statements and reports", async () => {
    const { ids, saul } = await seedLegal();
    expect((await receivables(deps, saul, {})).rows).toEqual([]);
    const status = await customerStatus(deps, saul, {});
    expect([status.owing.rows, status.settled.rows]).toEqual([[], []]);
    expect((await portfolioStatement(deps, saul, {})).customers).toEqual([]);
    const own = await customerStatement(deps, saul, ids.customerId, {});
    expect([own.totals.balance, own.bolivian]).toEqual(["0.00", null]);

    // Administration still sees all of it, at the rate agreed for the case.
    const whole = await customerStatement(deps, admin, ids.customerId, {});
    expect([whole.totals.balance, whole.bolivian?.balance]).toEqual(["751.70", "5231.83"]);
    expect((await portfolioStatement(deps, admin, {})).customers).toHaveLength(2);
  });

  it("reports what is owed to the day and what was collected, capital and interest apart", async () => {
    await seedLegal();
    expect(await legalCollectionReport(legalDeps("2026-11-15"), admin, {})).toMatchObject([
      { capitalUsd: "751.70", interestUsd: "7.52", totalUsd: "759.22", totalBob: "5284.17" },
    ]);
    expect(await legalCollectedReport(legalDeps("2026-11-15"), admin, {})).toMatchObject([
      { capitalUsd: "98.30", interestUsd: "1.70", totalUsd: "100.00", payments: 1 },
    ]);
    expect(await legalCollectedReport(legalDeps("2026-11-15"), admin, { from: "2026-11-06" })).toEqual([]);
    await expect(
      legalCollectedReport(legalDeps("2026-11-15"), actorWithRole("sales_technician"), {}),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
