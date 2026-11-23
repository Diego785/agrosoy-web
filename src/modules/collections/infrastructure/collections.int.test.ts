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
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { confirmNote, voidNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote } from "@/modules/sales/application/note-use-cases";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  currentRate,
  getPayment,
  listCharges,
  listDiscounts,
  listPayments,
  nextReceiptNumber,
  officialRate,
  recordCharge,
  recordDiscount,
  recordPayment,
  setDailyRate,
  setNextReceiptNumber,
  voidCharge,
  voidPayment,
} from "../application/collection-use-cases";
import {
  followOfficialRate,
  officialRateSettings,
  setFollowOfficialRate,
} from "../application/official-rate";
import { splitDebt, standingEntries } from "../domain/interest";
import { collectionLookups } from "./collection-lookups";

const admin = actorWithRole("admin");
const technician = actorWithRole("sales_technician");

/** Adds winter 2026 (April–September), so a customer can owe in two campaigns. */
async function seedWinter() {
  const { id } = await createCampaign(
    { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
    admin,
    { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" },
  );
  return id;
}

/** A confirmed credit note of US$ 2.200 for Roberto, dated `noteDate`. */
async function confirmedNote(ids: NoteFixtures, noteDate = "2026-10-26", overrides: object = {}) {
  const { id } = await createDraftNote(noteDeps(), technician, draftInput(ids, { noteDate, ...overrides }));
  await confirmNote(noteDeps(), technician, id, { paperNumber: "" });
  return id;
}

async function balances(customerId: string) {
  const rows = await collectionLookups(testDb).balances(customerId);
  return Object.fromEntries(rows.map((row) => [row.startsOn, row.balance.toDecimalString()]));
}

const payment = (ids: NoteFixtures, overrides: object = {}) => ({
  customerId: ids.customerId,
  paymentDate: "2026-11-02",
  amount: "3000",
  exchangeRate: "6.96",
  currency: "USD",
  method: "transfer",
  reference: "BNB 123",
  target: "oldest_debt",
  ...overrides,
});

describe("payments", () => {
  it("pays the oldest campaign first and gives receipt numbers in order", async () => {
    const ids = await seedNoteFixtures();
    await seedWinter();
    await confirmedNote(ids, "2026-05-10");
    await confirmedNote(ids, "2026-10-26");

    const first = await recordPayment(collectionDeps(), admin, payment(ids));
    expect(first.receiptNumber).toBe(1);
    expect(await balances(ids.customerId)).toEqual({ "2026-04-01": "0.00", "2026-10-01": "1400.00" });

    const view = await getPayment(collectionDeps(), admin, first.id);
    expect(view).toMatchObject({
      usdAmount: "3000.00",
      currency: "USD",
      method: "transfer",
      status: "recorded",
    });
    expect(view.allocations.map((allocation) => [allocation.campaign.season, allocation.usdAmount])).toEqual([
      ["winter", "2200.00"],
      ["summer", "800.00"],
    ]);

    const second = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "100" }));
    expect(second.receiptNumber).toBe(2);
  });

  it("keeps the printed number of a paper receipt and rejects a repeated one (D28)", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);

    const paper = await recordPayment(
      collectionDeps(),
      admin,
      payment(ids, { amount: "100", paperReceiptNumber: "2451" }),
    );
    expect(paper.receiptNumber).toBe(2451);
    await expect(
      recordPayment(collectionDeps(), admin, payment(ids, { amount: "100", paperReceiptNumber: "2451" })),
    ).rejects.toMatchObject({ code: "DUPLICATE", details: { field: "paperReceiptNumber" } });

    // The system's own numbers carry on where administration set them, above the pads.
    await setNextReceiptNumber(collectionDeps(), admin, { nextNumber: "100001" });
    expect(await nextReceiptNumber(collectionDeps(), admin)).toBe(100001);
    const issued = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "100" }));
    expect(issued.receiptNumber).toBe(100001);
    await expect(setNextReceiptNumber(collectionDeps(), admin, { nextNumber: "2451" })).rejects.toMatchObject(
      { code: "VALIDATION_FAILED", details: { fieldErrors: { nextNumber: expect.any(Array) } } },
    );
    await expect(
      setNextReceiptNumber(collectionDeps(), technician, { nextNumber: "200001" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("converts bolivianos at the payment's rate and can apply it to one note", async () => {
    const ids = await seedNoteFixtures();
    const noteId = await confirmedNote(ids);
    const { id } = await recordPayment(
      collectionDeps(),
      admin,
      payment(ids, { currency: "BOB", amount: "696", target: "note", noteId }),
    );
    const view = await getPayment(collectionDeps(), admin, id);
    expect(view).toMatchObject({ amount: "696.00", currency: "BOB", usdAmount: "100.00" });
    expect(view.allocations).toMatchObject([{ note: { id: noteId, number: 1 }, usdAmount: "100.00" }]);
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2100.00" });
  });

  it("keeps an overpayment as a credit in favor and rejects notes of other customers", async () => {
    const ids = await seedNoteFixtures();
    const noteId = await confirmedNote(ids);
    await recordPayment(collectionDeps(), admin, payment(ids, { amount: "2500" }));
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "-300.00" });

    await expect(
      recordPayment(
        collectionDeps(),
        admin,
        payment(ids, { customerId: ids.otherId, target: "note", noteId }),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { noteId: [expect.any(String)] } },
    });
  });

  it("gives the credit back to the debt when a payment is voided", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const { id } = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "500" }));
    await voidPayment(collectionDeps("2026-11-03"), admin, id, { reason: "Transferencia rechazada" });

    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2200.00" });
    expect(await getPayment(collectionDeps(), admin, id)).toMatchObject({
      status: "voided",
      voided: { reason: "Transferencia rechazada" },
    });
    await expect(
      voidPayment(collectionDeps(), admin, id, { reason: "Otra vez por error" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("is for administration only and needs a description when paid in kind", async () => {
    const ids = await seedNoteFixtures();
    await expect(recordPayment(collectionDeps(), technician, payment(ids))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      recordPayment(collectionDeps(), admin, payment(ids, { method: "in_kind" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      recordPayment(collectionDeps(), admin, payment(ids, { paymentDate: "2026-09-01" })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { paymentDate: [expect.any(String)] } },
    });
  });
});

describe("cash notes", () => {
  it("are confirmed with their payment, which settles them exactly", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(noteDeps(), technician, draftInput(ids, { paymentTerms: "cash" }));
    await expect(confirmNote(noteDeps(), technician, id, { paperNumber: "" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    const confirmed = await confirmNote(noteDeps(), technician, id, {
      paperNumber: "",
      payment: { currency: "BOB", method: "cash" },
    });
    expect(confirmed).toEqual({ number: 1, receiptNumber: 1 });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "0.00" });

    const [paymentId] = await collectionDeps().payments.settling(id);
    expect(await getPayment(collectionDeps(), admin, paymentId)).toMatchObject({
      currency: "BOB",
      amount: "15312.00",
      usdAmount: "2200.00",
      settlesNote: { id, number: 1 },
    });
    await expect(
      voidPayment(collectionDeps(), admin, paymentId, { reason: "Intento directo" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("keep the printed number of a paper receipt, never one already used (D28)", async () => {
    const ids = await seedNoteFixtures();
    const first = await createDraftNote(noteDeps(), technician, draftInput(ids, { paymentTerms: "cash" }));
    expect(
      await confirmNote(noteDeps(), technician, first.id, {
        paperNumber: "",
        paperReceiptNumber: "3480",
        payment: { currency: "USD", method: "cash" },
      }),
    ).toEqual({ number: 1, receiptNumber: 3480 });
    const second = await createDraftNote(noteDeps(), technician, draftInput(ids, { paymentTerms: "cash" }));
    await expect(
      confirmNote(noteDeps(), technician, second.id, {
        paperNumber: "",
        paperReceiptNumber: "3480",
        payment: { currency: "USD", method: "cash" },
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE", details: { field: "paperReceiptNumber" } });
  });

  it("void their payment together with the note", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(noteDeps(), technician, draftInput(ids, { paymentTerms: "cash" }));
    await confirmNote(noteDeps(), technician, id, {
      paperNumber: "",
      payment: { currency: "USD", method: "qr" },
    });
    await voidNote(noteDeps(), admin, id, { reason: "Se devolvió todo el producto" });

    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "0.00" });
    expect(await collectionDeps().payments.settling(id)).toEqual([]);
  });
});

describe("charges", () => {
  it("add to the debt with a reason and can be voided", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const campaignId = (await collectionLookups(testDb).campaignOn("2026-10-26"))!.id;
    const { id } = await recordCharge(collectionDeps(), admin, {
      customerId: ids.customerId,
      campaignId,
      chargeDate: "2026-11-02",
      concept: "interest",
      amount: "120.50",
      reason: "Interés por mora acordado",
    });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2320.50" });

    await voidCharge(collectionDeps(), admin, id, { reason: "Se condonó el interés" });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2200.00" });
  });
});

describe("the exchange rate in force", () => {
  it("is recorded by administration and read by whoever writes notes", async () => {
    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-02", rate: "6,97" });
    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-02", rate: "6.96" });
    expect(await currentRate(collectionDeps(), technician, "2026-11-02")).toEqual({
      rate: "6.9600",
      since: "2026-11-02",
    });
    await expect(
      setDailyRate(collectionDeps(), technician, { rateDate: "2026-11-02", rate: "7" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      currentRate(collectionDeps(), actorWithRole("warehouse_keeper"), "2026-11-02"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("stays the last one recorded until another replaces it (D36)", async () => {
    expect(await currentRate(collectionDeps(), technician, "2026-11-02")).toBeNull();

    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-02", rate: "12" });
    expect(await currentRate(collectionDeps(), technician, "2026-11-20")).toEqual({
      rate: "12.0000",
      since: "2026-11-02",
    });

    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-05", rate: "11.89" });
    expect(await currentRate(collectionDeps(), technician, "2026-11-20")).toMatchObject({ rate: "11.8900" });
    // A later rate doesn't reach back to the days before it.
    expect(await currentRate(collectionDeps(), technician, "2026-11-03")).toMatchObject({ rate: "12.0000" });
    expect(await currentRate(collectionDeps(), technician, "2026-11-01")).toBeNull();
  });

  it("offers the official rate only to whoever records it, and copes without it", async () => {
    const official = { latest: async () => ({ rate: "11.8900", date: "2026-11-06" }) };
    expect(await officialRate({ official }, admin)).toEqual({ rate: "11.8900", date: "2026-11-06" });
    await expect(officialRate({ official }, technician)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await officialRate({ official: { latest: async () => null } }, admin)).toBeNull();
  });
});

describe("lists", () => {
  it("finds payments by customer or receipt and filters by status", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const first = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "100" }));
    const second = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "200" }));
    await voidPayment(collectionDeps(), admin, second.id, { reason: "Se registró dos veces" });

    const everything = await listPayments(collectionDeps(), admin, {});
    expect(everything.total).toBe(2);
    expect(everything.pageSize).toBe(20);

    const voided = await listPayments(collectionDeps(), admin, { status: "voided" });
    expect(voided.items.map((item) => item.id)).toEqual([second.id]);

    const byReceipt = await listPayments(collectionDeps(), admin, {
      text: String(first.receiptNumber),
    });
    expect(byReceipt.items.map((item) => item.id)).toContain(first.id);

    const nobody = await listPayments(collectionDeps(), admin, { text: "nadie se llama asi" });
    expect(nobody).toMatchObject({ items: [], total: 0 });
  });

  it("finds charges by customer and filters by status", async () => {
    const ids = await seedNoteFixtures();
    await recordCharge(collectionDeps(), admin, {
      customerId: ids.customerId,
      campaignId: (await collectionLookups(testDb).campaignOn("2026-10-26"))!.id,
      chargeDate: "2026-11-02",
      concept: "interest",
      amount: "50",
      reason: "Interés por mora acordado",
    });

    expect((await listCharges(collectionDeps(), admin, {})).total).toBe(1);
    expect((await listCharges(collectionDeps(), admin, { status: "voided" })).total).toBe(0);
    expect((await listCharges(collectionDeps(), admin, { text: "nadie se llama asi" })).total).toBe(0);
  });
});

describe("following the official rate (D42)", () => {
  /** A stand-in for DolarApi that answers what the test says and counts the calls. */
  function officialSource(answer: { rate: string; date: string } | null) {
    const source = { calls: 0, latest: async () => (source.calls++, answer) };
    return source;
  }
  const follow = (official: ReturnType<typeof officialSource>, today: string) =>
    followOfficialRate({ ...collectionDeps(), official }, today);

  it("adopts the official rate once a day when it is on, and stops when a rate is typed", async () => {
    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-02", rate: "12" });
    const official = officialSource({ rate: "11.8100", date: "2026-11-07" });

    expect(await follow(official, "2026-11-07")).toEqual({ following: false });
    expect(official.calls).toBe(0);

    await setFollowOfficialRate(collectionDeps(), admin, { enabled: true });
    expect(await follow(official, "2026-11-07")).toEqual({ following: true, officialDate: "2026-11-07" });
    expect(await currentRate(collectionDeps(), admin, "2026-11-07")).toEqual({
      rate: "11.8100",
      since: "2026-11-07",
    });
    // The same day asks the service once.
    await follow(official, "2026-11-07");
    expect(official.calls).toBe(1);

    // "Usar oficial" keeps following; a typed rate stops it.
    await setDailyRate(collectionDeps(), admin, {
      rateDate: "2026-11-08",
      rate: "11.81",
      source: "official",
    });
    expect((await officialRateSettings(collectionDeps(), admin)).followOfficial).toBe(true);
    expect(await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-08", rate: "12.10" })).toEqual({
      stoppedFollowing: true,
    });
    expect((await officialRateSettings(collectionDeps(), admin)).followOfficial).toBe(false);
  });

  it("keeps the last rate when the service is down or a day behind", async () => {
    await setDailyRate(collectionDeps(), admin, { rateDate: "2026-11-02", rate: "12" });
    await setFollowOfficialRate(collectionDeps(), admin, { enabled: true });

    expect(await follow(officialSource(null), "2026-11-07")).toEqual({ following: true, officialDate: null });
    expect(await currentRate(collectionDeps(), admin, "2026-11-07")).toMatchObject({ rate: "12.0000" });

    // Next day: the service still shows the 7th; it is adopted with its own date, never as today's.
    const behind = officialSource({ rate: "11.8100", date: "2026-11-07" });
    expect(await follow(behind, "2026-11-08")).toEqual({ following: true, officialDate: "2026-11-07" });
    expect(await currentRate(collectionDeps(), admin, "2026-11-08")).toEqual({
      rate: "11.8100",
      since: "2026-11-07",
    });
    await expect(
      setFollowOfficialRate(collectionDeps(), technician, { enabled: false }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("receipts", () => {
  it("keep the balances of the moment they were issued (D27)", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const { id } = await recordPayment(collectionDeps(), admin, payment(ids, { amount: "200" }));
    await recordPayment(collectionDeps(), admin, payment(ids, { amount: "300" }));

    // Later payments leave the first receipt as it was.
    const first = await getPayment(collectionDeps(), admin, id);
    expect(first.balance).toEqual({ before: "2200.00", after: "2000.00" });
  });

  it("keep the concept administration wrote", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const { id } = await recordPayment(
      collectionDeps(),
      admin,
      payment(ids, { amount: "200", concept: "Anticipo de la cosecha" }),
    );
    expect((await getPayment(collectionDeps(), admin, id)).concept).toBe("Anticipo de la cosecha");
  });
});

describe("charge concepts", () => {
  it("lowers the debt with a price adjustment, and a void gives it back (D24)", async () => {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const campaignId = (await collectionLookups(testDb).campaignOn("2026-10-26"))!.id;
    const { id } = await recordCharge(collectionDeps(), admin, {
      customerId: ids.customerId,
      campaignId,
      chargeDate: "2026-11-02",
      concept: "price_adjustment",
      direction: "credit",
      amount: "200",
      reason: "Precio acordado con gerencia",
    });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2000.00" });

    await voidCharge(collectionDeps(), admin, id, { reason: "Se registró por error" });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2200.00" });
  });

  it("rejects lowering the debt with interest", async () => {
    const ids = await seedNoteFixtures();
    const campaignId = (await collectionLookups(testDb).campaignOn("2026-10-26"))!.id;
    await expect(
      recordCharge(collectionDeps(), admin, {
        customerId: ids.customerId,
        campaignId,
        chargeDate: "2026-11-02",
        concept: "interest",
        direction: "credit",
        amount: "50",
        reason: "Interés por mora",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("discounts (D49)", () => {
  /** Roberto owes US$ 2.200 of capital and US$ 300 of interest charged on 5 November. */
  async function owingInterest() {
    const ids = await seedNoteFixtures();
    await confirmedNote(ids);
    const campaignId = (await collectionLookups(testDb).campaignOn("2026-10-26"))!.id;
    await recordCharge(collectionDeps(), admin, {
      customerId: ids.customerId,
      campaignId,
      chargeDate: "2026-11-05",
      concept: "interest",
      amount: "300",
      reason: "3 % por mora",
    });
    const discount = (overrides: object = {}) => ({
      customerId: ids.customerId,
      campaignId,
      discountDate: "2026-11-10",
      on: "interest",
      unit: "usd",
      value: "150",
      reason: "Paga todo su saldo",
      ...overrides,
    });
    return { ids, campaignId, discount };
  }

  async function owed(customerId: string, campaignId: string) {
    const entries = await collectionLookups(testDb).debtEntries(customerId, campaignId);
    const split = splitDebt(standingEntries(entries));
    return { capital: split.capital.toDecimalString(), interest: split.interest.toDecimalString(), split };
  }

  it("takes a percent of the interest owed, and the next payment covers only what is left of it", async () => {
    const { ids, campaignId, discount } = await owingInterest();
    const recorded = await recordDiscount(
      collectionDeps(),
      admin,
      discount({ unit: "percent", value: "50" }),
    );
    expect(recorded.usdAmount).toBe("150.00");
    expect(await owed(ids.customerId, campaignId)).toMatchObject({ capital: "2200.00", interest: "150.00" });

    await recordPayment(collectionDeps(), admin, payment(ids, { paymentDate: "2026-11-12", amount: "1000" }));
    const after = await owed(ids.customerId, campaignId);
    expect(after).toMatchObject({ capital: "1350.00", interest: "0.00" });
    expect([...after.split.payments.values()][0]?.toInterest.toDecimalString()).toBe("150.00");

    const discounts = await listDiscounts(collectionDeps(), admin, {});
    expect(
      discounts.items.map((item) => [item.concept, item.usdAmount, item.direction, item.reason]),
    ).toEqual([["interest_discount", "150.00", "credit", "50 % de US$ 300,00 · Paga todo su saldo"]]);
    // Discounts have a page of their own; the charges page keeps the interest only.
    const charges = await listCharges(collectionDeps(), admin, {});
    expect(charges.items.map((item) => item.concept)).toEqual(["interest"]);
  });

  it("never takes off more than was owed on its day, nor what wasn't owed", async () => {
    const { ids, campaignId, discount } = await owingInterest();
    await expect(
      recordDiscount(collectionDeps(), admin, discount({ value: "300.01" })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { value: ["No puede pasar de lo que debía ese día: US$ 300.00 de interés."] } },
    });
    // Before the interest was charged there was none to discount.
    await expect(
      recordDiscount(collectionDeps(), admin, discount({ discountDate: "2026-11-01" })),
    ).rejects.toMatchObject({
      details: { fieldErrors: { on: ["Ese día no debía interés en esta campaña."] } },
    });
    await expect(
      recordDiscount(collectionDeps(), admin, discount({ on: "capital", value: "2200.01" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await owed(ids.customerId, campaignId)).toMatchObject({ capital: "2200.00", interest: "300.00" });
  });

  it("lowers capital with a discount on it, and a void gives it back", async () => {
    const { ids, campaignId, discount } = await owingInterest();
    const { id } = await recordDiscount(collectionDeps(), admin, discount({ on: "capital", value: "200" }));
    expect(await owed(ids.customerId, campaignId)).toMatchObject({ capital: "2000.00", interest: "300.00" });
    expect(await balances(ids.customerId)).toEqual({ "2026-10-01": "2300.00" });

    await voidCharge(collectionDeps(), admin, id, { reason: "Se registró por error" });
    expect(await owed(ids.customerId, campaignId)).toMatchObject({ capital: "2200.00", interest: "300.00" });
    const actions = await testDb.select({ action: auditLog.action }).from(auditLog);
    expect(actions.map((row) => row.action)).toEqual(
      expect.arrayContaining(["collections.record_discount", "collections.void_discount"]),
    );
  });

  it("is administration's: a technician can't give one, and a charge can't pass for one", async () => {
    const { discount, ids, campaignId } = await owingInterest();
    await expect(recordDiscount(collectionDeps(), technician, discount())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      recordCharge(collectionDeps(), admin, {
        customerId: ids.customerId,
        campaignId,
        chargeDate: "2026-11-10",
        concept: "interest_discount",
        direction: "credit",
        amount: "150",
        reason: "Descuento",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
