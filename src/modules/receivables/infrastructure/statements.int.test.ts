import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import {
  collectionDeps,
  draftInput,
  noteDeps,
  seedNoteFixtures,
  type NoteFixtures,
} from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import {
  removeDueDateExtension,
  setDueDateExtension,
} from "@/modules/campaigns/application/due-date-extensions";
import {
  customerExistence,
  drizzleCampaignRepository,
  drizzleDueDateExtensionRepository,
} from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import {
  recordCharge,
  recordPayment,
  setDailyRate,
} from "@/modules/collections/application/collection-use-cases";
import { confirmNote, voidNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote } from "@/modules/sales/application/note-use-cases";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { customerStatement, portfolioStatement } from "../application/statement-use-cases";
import { drizzleStatementReader } from "./drizzle-statement-reader";

const admin = actorWithRole("admin");
const technician = actorWithRole("sales_technician");
const deps = { statements: drizzleStatementReader(testDb), today: () => "2026-11-02" };

async function confirmed(ids: NoteFixtures, overrides: object = {}) {
  const { id } = await createDraftNote(noteDeps(), technician, draftInput(ids, overrides));
  await confirmNote(noteDeps(), technician, id, { paperNumber: "" });
  return id;
}

/** Roberto: a winter note paid in full, a summer note partly paid, a charge and a voided note. */
async function seedHistory() {
  const ids = await seedNoteFixtures();
  const { id: winterId } = await createCampaign(
    { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
    admin,
    { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" },
  );
  await confirmed(ids, { noteDate: "2026-05-10" });
  await confirmed(ids, { noteDate: "2026-10-26" });
  const voided = await confirmed(ids, {
    noteDate: "2026-10-27",
    lines: [{ presentationId: ids.energy, quantity: "4", unitPrice: "62.5", freeOfCharge: "" }],
  });
  await voidNote(noteDeps("2026-10-28"), admin, voided, { reason: "Se cargó dos veces" });
  await recordPayment(collectionDeps(), admin, {
    customerId: ids.customerId,
    paymentDate: "2026-11-01",
    amount: "20880",
    exchangeRate: "6.96",
    currency: "BOB",
    method: "transfer",
    target: "oldest_debt",
  });
  const summer = (await collectionDeps().lookups.campaignOn("2026-11-01"))!.id;
  await recordCharge(collectionDeps(), admin, {
    concept: "interest",
    customerId: ids.customerId,
    campaignId: summer,
    chargeDate: "2026-11-02",
    amount: "50",
    reason: "Interés acordado",
  });
  return { ids, winterId, summer };
}

describe("customer statement", () => {
  it("lists every movement with the sheet's columns, per campaign and aged, without voided ones", async () => {
    const { ids } = await seedHistory();
    const statement = await customerStatement(deps, technician, ids.customerId, {});

    expect(statement.totals).toEqual({
      delivered: "4400.00",
      paid: "3000.00",
      returned: "0.00",
      other: "50.00",
      balance: "1450.00",
      status: "owing",
    });
    expect(
      statement.lines.map((line) => [line.date, line.kind, line.noteNumber, line.description, line.amount]),
    ).toEqual([
      ["2026-05-10", "delivery", 1, "Fulvin 40-22", "2200.00"],
      ["2026-05-10", "delivery", 1, "4-energy", "0.00"],
      ["2026-10-26", "delivery", 2, "Fulvin 40-22", "2200.00"],
      ["2026-10-26", "delivery", 2, "4-energy", "0.00"],
      // Note 3 was voided: neither it nor its reversal reaches the customer.
      ["2026-11-01", "payment", null, "", "2200.00"],
      ["2026-11-01", "payment", null, "", "800.00"],
      ["2026-11-02", "charge", null, "Interés acordado", "50.00"],
    ]);
    expect(statement.lines[4]?.receipt).toEqual({
      number: 1,
      method: "transfer",
      currency: "BOB",
      amount: "20880.00",
      usdAmount: "3000.00",
    });
    expect(statement.byCampaign?.map((row) => [row.season, row.totals.balance])).toEqual([
      ["winter", "0.00"],
      ["summer", "1450.00"],
    ]);
    expect(statement.aging).toEqual({ upTo30: "1450.00", upTo60: "0.00", upTo90: "0.00", over90: "0.00" });
  });

  it("can be limited to one campaign", async () => {
    const { ids, winterId } = await seedHistory();
    const statement = await customerStatement(deps, admin, ids.customerId, { campaignId: winterId });
    expect(statement.totals).toMatchObject({
      delivered: "2200.00",
      paid: "2200.00",
      balance: "0.00",
      status: "settled",
    });
  });
});

describe("the debt in bolivianos (D73)", () => {
  it("values what is left of each note at its rate and the rest at the rate in force", async () => {
    const { ids, winterId } = await seedHistory();
    // Without a rate for the interest, there is no figure to give.
    expect((await customerStatement(deps, admin, ids.customerId, {})).bolivian).toBeNull();

    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-01", rate: "12", source: "typed" });
    // 1.400 left of the summer note at 6,96 and 50 of interest at 12,00.
    expect((await customerStatement(deps, admin, ids.customerId, {})).bolivian).toEqual({
      balance: "10344.00",
      rateInForce: "12.0000",
    });
    // The winter note is paid: nothing is owed in either currency.
    const winter = await customerStatement(deps, admin, ids.customerId, { campaignId: winterId });
    expect(winter.bolivian).toBeNull();
  });
});

describe("overdue debt (D37)", () => {
  /** Roberto owes a winter note of US$ 2.200 (due 30/11/2026) and a summer one (due 31/05/2027). */
  async function owingBoth() {
    const ids = await seedNoteFixtures();
    const { id: winterId } = await createCampaign(
      { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
      admin,
      { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" },
    );
    await confirmed(ids, { noteDate: "2026-05-10" });
    await confirmed(ids, { noteDate: "2026-10-26" });
    return { ids, winterId };
  }
  const on = (today: string) => ({ statements: drizzleStatementReader(testDb), today: () => today });
  const extensions = () => ({
    campaigns: drizzleCampaignRepository(testDb),
    extensions: drizzleDueDateExtensionRepository(testDb),
    customers: customerExistence(testDb),
    audit: drizzleAuditTrail(testDb),
  });

  it("counts a campaign's balance as overdue after its due date, also in the portfolio", async () => {
    const { ids } = await owingBoth();
    expect((await customerStatement(on("2026-11-30"), admin, ids.customerId, {})).overdue).toBe("0.00");

    const statement = await customerStatement(on("2026-12-01"), admin, ids.customerId, {});
    expect(statement.overdue).toBe("2200.00");
    expect(statement.byCampaign?.map((row) => [row.season, row.dueOn, row.overdue])).toEqual([
      ["winter", "2026-11-30", "2200.00"],
      ["summer", "2027-05-31", "0.00"],
    ]);
    const portfolio = await portfolioStatement(on("2026-12-01"), admin, { technicianId: "all" });
    expect(portfolio.customers).toMatchObject([{ name: "Roberto Mamani", overdue: "2200.00" }]);
  });

  it("filters the customers past due, leaving out those who owe on time", async () => {
    const { ids } = await owingBoth();
    await confirmed(ids, { customerId: ids.otherId, propertyId: "", noteDate: "2026-10-27" });
    const names = async (today: string, status: string) =>
      (await portfolioStatement(on(today), admin, { technicianId: "all", status })).customers.map(
        (customer) => customer.name,
      );

    expect(await names("2026-12-01", "owing")).toEqual(["Roberto Mamani", "Tito Cruz"]);
    expect(await names("2026-12-01", "overdue")).toEqual(["Roberto Mamani"]);
    expect(await names("2026-11-30", "overdue")).toEqual([]);
  });

  it("waits for a customer's extension, and only administration gives one", async () => {
    const { ids, winterId } = await owingBoth();
    const extension = {
      customerId: ids.customerId,
      campaignId: winterId,
      reason: "Cosecha tarde en el norte",
    };

    await expect(
      setDueDateExtension(extensions(), admin, { ...extension, dueOn: "2026-11-15" }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { dueOn: expect.any(Array) } },
    });
    await expect(
      setDueDateExtension(extensions(), technician, { ...extension, dueOn: "2026-12-15" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await setDueDateExtension(extensions(), admin, { ...extension, dueOn: "2026-12-15" });

    const extended = await customerStatement(on("2026-12-01"), admin, ids.customerId, {});
    expect(extended.overdue).toBe("0.00");
    expect(extended.byCampaign?.[0]).toMatchObject({
      dueOn: "2026-12-15",
      campaignDueOn: "2026-11-30",
      extension: { dueOn: "2026-12-15", reason: "Cosecha tarde en el norte" },
    });
    expect((await customerStatement(on("2026-12-16"), admin, ids.customerId, {})).overdue).toBe("2200.00");

    await removeDueDateExtension(extensions(), admin, { customerId: ids.customerId, campaignId: winterId });
    expect((await customerStatement(on("2026-12-01"), admin, ids.customerId, {})).overdue).toBe("2200.00");
  });
});

describe("portfolio statement", () => {
  it("adds up every customer and starts technicians on their own portfolio", async () => {
    await seedHistory();
    expect((await portfolioStatement(deps, technician, {})).customers).toEqual([]);

    const statement = await portfolioStatement(deps, technician, { technicianId: "all" });
    expect(statement.customers).toMatchObject([
      { name: "Roberto Mamani", totals: { balance: "1450.00", status: "owing" }, over90: null },
    ]);
    expect(statement.totals.balance).toBe("1450.00");
    expect(statement.collectedPerMille).toBe(682);
  });

  it("filters customers who owe and shows debt older than 90 days", async () => {
    const ids = await seedNoteFixtures();
    await createCampaign(
      { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
      admin,
      { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" },
    );
    await confirmed(ids, { noteDate: "2026-05-10" });
    await confirmed(ids, { customerId: ids.otherId, propertyId: "", noteDate: "2026-10-26" });
    await recordPayment(collectionDeps(), admin, {
      customerId: ids.otherId,
      paymentDate: "2026-11-01",
      amount: "2200",
      exchangeRate: "6.96",
      currency: "USD",
      method: "cash",
      target: "oldest_debt",
    });

    const owing = await portfolioStatement(deps, admin, { status: "owing" });
    expect(owing.customers).toMatchObject([{ name: "Roberto Mamani", over90: "2200.00" }]);
  });

  it("gives each technician the debt of their own notes, whoever looks after the customer (D46)", async () => {
    const ids = await seedNoteFixtures();
    const technicianNamed = async (name: string) => {
      const { id } = await drizzleUserDirectory(testDb).create(
        newUserAccount({ name, username: name.toLowerCase(), role: "sales_technician" }),
        "temporary-password",
      );
      return actorWithRole("sales_technician", id, name);
    };
    const favio = await technicianNamed("Favio");
    const saul = await technicianNamed("Saul");
    // Roberto bought from Favio first (US$ 2.200), then from Saúl (US$ 2.200), and paid US$ 3.000.
    await confirmed(ids, { noteDate: "2026-10-20", technicianId: favio.id });
    await confirmed(ids, { noteDate: "2026-10-26", technicianId: saul.id });
    await recordPayment(collectionDeps(), admin, {
      customerId: ids.customerId,
      paymentDate: "2026-11-01",
      amount: "3000",
      exchangeRate: "6.96",
      currency: "USD",
      method: "transfer",
      target: "oldest_debt",
    });

    const ofFavio = await portfolioStatement(deps, favio, {});
    expect(ofFavio.customers).toMatchObject([
      { name: "Roberto Mamani", totals: { delivered: "2200.00", paid: "2200.00", balance: "0.00" } },
    ]);
    const ofSaul = await portfolioStatement(deps, admin, { technicianId: saul.id });
    expect(ofSaul.customers).toMatchObject([
      { name: "Roberto Mamani", totals: { delivered: "2200.00", paid: "800.00", balance: "1400.00" } },
    ]);
    expect(ofSaul.collectedPerMille).toBe(364);
  });
});
