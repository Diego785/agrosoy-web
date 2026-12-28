import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { collectionDeps, legalDeps, seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { recordPayment, voidPayment } from "@/modules/collections/application/collection-use-cases";
import { pendingInterest, updateInterestSettings } from "@/modules/collections/application/late-interest";
import { recordOpeningBalance } from "@/modules/collections/application/opening-balances";
import { chargeRecord } from "@/modules/collections/domain/payment";
import { drizzleChargeRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { drizzleLateInterestRepository } from "@/modules/collections/infrastructure/drizzle-late-interest-repository";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { ledgerEntries } from "@/modules/receivables/infrastructure/ledger.tables";
import { Money } from "@/shared/domain/money";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { agreementStart, cancelAgreement, recordAgreement } from "../application/legal-agreements";
import {
  fixInterest,
  previewInterest,
  resumeInterest,
  setInterestStart,
  voidInterest,
} from "../application/legal-interest";
import { legalDebtOf } from "../application/legal-payments";
import {
  accountOptions,
  addAccounts,
  closeLegalCase,
  collectedInLegal,
  getLegalCase,
  listLegalCases,
  openLegalCase,
  removeCampaign,
  removeLegalCase,
  updateLegalCase,
} from "../application/legal-use-cases";

const admin = actorWithRole("admin");
const lawyer = actorWithRole("lawyer");

const TERMS = { ratePercent: "3", exchangeRate: "6.96" };

const interestDeps = (today: string) => ({
  interest: drizzleLateInterestRepository(testDb),
  charges: drizzleChargeRepository(testDb),
  ledger: drizzleLedgerRepository(testDb),
  settings: drizzleSettingsStore(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => today,
});

/** Winter 2025 (due 30/11/2025) with Roberto owing US$ 10.000 in it, and nothing in legal collection. */
async function seedDebt() {
  const ids = await seedNoteFixtures();
  const { id: oldId } = await createCampaign(
    { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) },
    admin,
    { season: "winter", year: 2025, startsOn: "2025-04-01", endsOn: "2025-09-30" },
  );
  await recordOpeningBalance(collectionDeps(), admin, {
    customerId: ids.customerId,
    campaignId: oldId,
    balanceDate: "2025-09-30",
    amount: "10000",
  });
  const campaigns = await drizzleCampaignRepository(testDb).list();
  const newId = campaigns.find((campaign) => campaign.id !== oldId)!.id;
  return { ids, oldId, newId };
}

async function seed() {
  const seeded = await seedDebt();
  const { id: caseId } = await openLegalCase(legalDeps("2026-12-05"), admin, {
    customerId: seeded.ids.customerId,
    openedOn: "2026-12-01",
    campaigns: [{ campaignId: seeded.oldId, interestFrom: "2025-12-01" }],
    newDebts: [],
    fileNumber: "123/2026",
    ...TERMS,
  });
  return { ...seeded, caseId };
}

const detailOf = (caseId: string, today: string) => getLegalCase(legalDeps(today), admin, caseId);

const pay = (
  customerId: string,
  paymentDate: string,
  amount: string,
  target: "legal" | "oldest_debt" = "legal",
) =>
  recordPayment(collectionDeps(paymentDate), admin, {
    customerId,
    paymentDate,
    amount,
    exchangeRate: "6.96",
    currency: "USD",
    method: "transfer",
    target,
  });

type Line = { dueOn: string; kind: "capital" | "interest"; usdAmount: string };

/**
 * Capital US$ 10.000 in two installments, January and February. The interest computed is the
 * US$ 3.640 that ran up to 5 December (364 days), 30 days on 10.000 and 30 on 5.000: US$ 4.090.
 */
const agree = (
  caseId: string,
  interestUsd = "4090",
  extra: { installments?: Line[]; interestReason?: string } = {},
) =>
  recordAgreement(legalDeps("2026-12-05"), admin, caseId, {
    agreedOn: "2026-12-05",
    capitalUsd: "10000",
    interestUsd,
    interestReason: extra.interestReason,
    installments: extra.installments ?? [
      { dueOn: "2027-01-05", kind: "capital", usdAmount: "5000" },
      { dueOn: "2027-02-05", kind: "capital", usdAmount: "5000" },
      { dueOn: "2027-03-05", kind: "interest", usdAmount: interestUsd },
    ],
  });

const invalid = { code: "VALIDATION_FAILED" };

describe("interest by the day in legal collection (D74)", () => {
  it("runs on the capital from the day after the due date, and late interest leaves the campaign alone", async () => {
    const { ids, caseId } = await seed();
    const detail = await detailOf(caseId, "2026-12-05");
    expect(detail.campaigns).toMatchObject([
      {
        capitalUsd: "10000.00",
        chargedInterestUsd: "0.00",
        runningInterestUsd: "3640.00",
        totalUsd: "13640.00",
        running: [{ from: "2025-12-01", to: "2026-12-05", days: 364, usdAmount: "3640.00" }],
      },
    ]);
    expect([detail.totalUsd, detail.totalBob]).toEqual(["13640.00", "94934.40"]);

    await updateInterestSettings(interestDeps("2026-11-11"), admin, {
      ratePercent: "3",
      graceDays: "30",
      startsOn: "2026-11-01",
    });
    const { proposals } = await pendingInterest(interestDeps("2027-01-01"), admin);
    expect(proposals.filter((proposal) => proposal.customer.id === ids.customerId)).toEqual([]);
  });

  it("charges what ran up to a payment's day, covers interest first and runs on the capital left", async () => {
    const { ids, oldId, caseId } = await seed();
    const { id: paymentId } = await pay(ids.customerId, "2026-12-20", "5000");
    // 379 days: US$ 3.790 of interest, and 1.210 of capital.
    const after = await detailOf(caseId, "2026-12-20");
    expect([after.capitalUsd, after.interestUsd]).toEqual(["8790.00", "0.00"]);
    expect(after.collected).toEqual({ capitalUsd: "1210.00", interestUsd: "3790.00", totalUsd: "5000.00" });
    expect(after.payments).toMatchObject([{ paymentId, capitalUsd: "1210.00", interestUsd: "3790.00" }]);
    expect(after.interestCharges).toMatchObject([
      { from: "2025-12-01", through: "2026-12-20", days: 379, chargedUsd: "3790.00", canVoid: true },
    ]);
    // 30 days on 8.790.
    expect((await detailOf(caseId, "2027-01-20")).interestUsd).toBe("263.70");

    expect(await collectedInLegal(legalDeps("2027-01-20"), {})).toMatchObject([
      { capitalUsd: "1210.00", interestUsd: "3790.00", payments: 1, campaign: { id: oldId } },
    ]);
    expect(await collectedInLegal(legalDeps("2027-01-20"), { from: "2027-01-01" })).toEqual([]);

    await voidPayment(collectionDeps("2027-01-20"), admin, paymentId, { reason: "Se registró dos veces" });
    const voided = await detailOf(caseId, "2027-01-20");
    // The interest charged stays; the 30 days since then run on the whole capital again.
    expect([voided.capitalUsd, voided.interestUsd]).toEqual(["10000.00", "4090.00"]);
    expect(voided.collected.totalUsd).toBe("0.00");
  });

  it("reads the interest charged along with a payment before it, whatever ids the two entries got", async () => {
    const { ids, oldId } = await seed();
    const { id: chargeId } = await drizzleChargeRepository(testDb).insert(
      chargeRecord({
        chargeDate: "2026-12-05",
        customerId: ids.customerId,
        campaignId: oldId,
        concept: "interest",
        direction: "debit",
        amount: Money.parse("3640"),
        reason: "Interés hasta el día del pago",
      }),
      admin.id,
    );
    // One statement, one time for both, and the payment with the lowest id.
    const entry = {
      customerId: ids.customerId,
      campaignId: oldId,
      entryDate: "2026-12-05",
      createdBy: admin.id,
    };
    const id = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-000000000000`;
    await testDb.insert(ledgerEntries).values([
      { ...entry, id: id("0"), kind: "payment", amount: "-5000", sourceType: "payment", sourceId: id("1") },
      { ...entry, id: id("f"), kind: "charge", amount: "3640", sourceType: "charge", sourceId: chargeId },
    ]);
    const entries = await legalDeps("2026-12-05").lookups.entries(ids.customerId);
    expect(entries.slice(-2).map((row) => [row.kind, row.isInterest])).toEqual([
      ["charge", true],
      ["payment", false],
    ]);
  });

  it("doesn't mix a payment to legal collection with the customer's other debt", async () => {
    const { ids, newId, caseId } = await seed();
    await expect(pay(ids.customerId, "2026-12-20", "100", "oldest_debt")).rejects.toMatchObject(invalid);
    await expect(pay(ids.customerId, "2026-11-20", "100")).rejects.toMatchObject(invalid);
    await expect(pay(ids.otherId, "2026-12-20", "100")).rejects.toMatchObject(invalid);

    await recordOpeningBalance(collectionDeps(), admin, {
      customerId: ids.customerId,
      campaignId: newId,
      balanceDate: "2026-10-15",
      amount: "800",
    });
    await pay(ids.customerId, "2026-12-20", "300", "oldest_debt");
    const detail = await detailOf(caseId, "2026-12-20");
    expect([detail.capitalUsd, detail.collected.totalUsd]).toEqual(["10000.00", "0.00"]);
    expect(await legalDebtOf(legalDeps("2026-12-20"), ids.customerId)).toMatchObject({
      caseId,
      exchangeRate: "6.9600",
      totalUsd: "13790.00",
      hasAgreement: false,
    });
  });

  it("fixes the interest up to a day still to come, closes it there, and can undo it", async () => {
    const { oldId, caseId } = await seed();
    const deps = legalDeps("2026-12-05");
    const preview = await previewInterest(deps, admin, caseId, {
      campaignId: oldId,
      throughOn: "2026-12-31",
    });
    expect([preview.days, preview.usdAmount]).toEqual([389, "3890.00"]);
    const fix = (input: object) =>
      fixInterest(deps, admin, caseId, {
        campaignId: oldId,
        throughOn: "2026-12-31",
        computedUsd: "3890",
        usdAmount: "3890",
        ...input,
      });
    await expect(fix({ computedUsd: "3000", usdAmount: "3000" })).rejects.toMatchObject(invalid);
    await expect(fix({ usdAmount: "2000" })).rejects.toMatchObject(invalid);
    await fix({ usdAmount: "2000", reason: "Fijado en la sentencia", close: true });

    const later = await detailOf(caseId, "2027-06-30");
    expect(later.campaigns).toMatchObject([
      { interestUsd: "2000.00", runningInterestUsd: "0.00", interestUntil: "2026-12-31" },
    ]);

    await resumeInterest(legalDeps("2027-01-30"), admin, caseId, oldId);
    expect((await detailOf(caseId, "2027-01-30")).interestUsd).toBe("2300.00");

    const [charge] = later.interestCharges;
    await voidInterest(legalDeps("2027-01-30"), admin, caseId, charge!.id, { reason: "Error de fecha" });
    // From 1/12/2025 again: 419 days.
    expect((await detailOf(caseId, "2027-01-30")).interestUsd).toBe("4190.00");
    await expect(
      voidInterest(legalDeps("2027-01-30"), admin, caseId, charge!.id, { reason: "Otra vez" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});

describe("payment agreements in legal collection (D74)", () => {
  it("adds the interest up to the last capital installment to what ran until it was signed", async () => {
    const { caseId } = await seed();
    expect(await agreementStart(legalDeps("2026-12-05"), admin, caseId)).toMatchObject({
      capitalUsd: "10000.00",
      interestUsd: "3640.00",
      exchangeRate: "6.9600",
    });
    await agree(caseId);
    const detail = await detailOf(caseId, "2026-12-05");
    expect(detail.status).toBe("agreement");
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["10000.00", "4090.00"]);
    expect(detail.agreement).toMatchObject({
      interestOwedUsd: "3640.00",
      projectedUsd: "450.00",
      interestThrough: "2027-02-05",
      interestReason: null,
      periods: [
        { from: "2026-12-05", to: "2027-01-05", days: 30, baseUsd: "10000.00", chargedUsd: "300.00" },
        { from: "2027-01-05", to: "2027-02-05", days: 30, baseUsd: "5000.00", chargedUsd: "150.00" },
      ],
    });
    // Nothing else runs until the last capital installment.
    expect((await detailOf(caseId, "2027-02-05")).interestUsd).toBe("4090.00");
    expect((await detailOf(caseId, "2027-02-15")).interestUsd).toBe("4190.00");
  });

  it("asks for a reason to agree another figure; a lower one is a discount", async () => {
    const { caseId } = await seed();
    await expect(agree(caseId, "2000")).rejects.toMatchObject(invalid);
    await agree(caseId, "2000", { interestReason: "Negociado por el abogado" });
    const detail = await detailOf(caseId, "2026-12-05");
    expect(detail.interestUsd).toBe("2000.00");
    expect(detail.agreement!.interestReason).toBe("Negociado por el abogado");
    expect(detail.agreement!.periods.map((period) => period.chargedUsd)).toEqual(["0.00", "0.00"]);
  });

  it("takes payments to capital first while it stands", async () => {
    const { ids, caseId } = await seed();
    await agree(caseId);
    await pay(ids.customerId, "2026-12-10", "6000");
    const detail = await detailOf(caseId, "2027-01-20");
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["4000.00", "4090.00"]);
    expect(detail.agreement!.installments.map((item) => [item.status, item.paidUsd])).toEqual([
      ["paid", "5000.00"],
      ["partial", "1000.00"],
      ["pending", "0.00"],
    ]);
    // Past the last capital installment, the capital still owed earns interest again.
    expect((await detailOf(caseId, "2027-02-15")).interestUsd).toBe("4130.00");
  });

  it("gives back the days still to come when it is cancelled, and interest runs again", async () => {
    const { ids, caseId } = await seed();
    await agree(caseId);
    await pay(ids.customerId, "2026-12-10", "6000");
    // 15 of the 30 days on 5.000 were still to come.
    expect(
      await cancelAgreement(legalDeps("2027-01-20"), admin, caseId, { reason: "No pagó la segunda cuota" }),
    ).toEqual({ givenBackUsd: "75.00" });
    const cancelled = await detailOf(caseId, "2027-01-20");
    expect([cancelled.status, cancelled.capitalUsd, cancelled.interestUsd]).toEqual([
      "defaulted",
      "4000.00",
      "4015.00",
    ]);
    // Five days on 4.000 (US$ 20), and the payment covers interest first.
    await pay(ids.customerId, "2027-01-25", "500");
    const detail = await detailOf(caseId, "2027-01-25");
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["4000.00", "3535.00"]);
  });
});

describe("accounts in legal collection (D74)", () => {
  it("registers a customer with a debt that wasn't in the system, by the lawyer, with the default terms", async () => {
    const { ids, oldId } = await seedDebt();
    const deps = legalDeps("2026-12-05");
    const options = await accountOptions(deps, lawyer, ids.otherId);
    expect(options.campaigns).toEqual([]);
    expect(options.otherCampaigns.map((campaign) => campaign.id)).toContain(oldId);
    const { id: caseId } = await openLegalCase(deps, lawyer, {
      customerId: ids.otherId,
      openedOn: "2026-12-01",
      campaigns: [],
      newDebts: [{ campaignId: oldId, capitalUsd: "1500", interestFrom: "2026-12-01" }],
      stage: "verbal",
      ratePercent: "1",
      exchangeRate: "10",
    });
    const detail = await getLegalCase(legalDeps("2026-12-31"), lawyer, caseId);
    expect(detail).toMatchObject({
      ratePercent: "3.00",
      exchangeRate: "6.9600",
      stage: "verbal",
      capitalUsd: "1500.00",
      interestUsd: "43.50",
    });
    await expect(
      fixInterest(deps, lawyer, caseId, {
        campaignId: oldId,
        throughOn: "2026-12-05",
        computedUsd: "6",
        usdAmount: "6",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      recordPayment(collectionDeps("2026-12-05"), lawyer, {
        customerId: ids.otherId,
        paymentDate: "2026-12-05",
        amount: "10",
        exchangeRate: "6.96",
        currency: "USD",
        method: "cash",
        target: "legal",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("adds an account to the case, changes its terms and takes one out while nothing was charged", async () => {
    const { ids, oldId, newId, caseId } = await seed();
    const deps = legalDeps("2026-12-05");
    await addAccounts(deps, admin, caseId, {
      campaigns: [],
      newDebts: [{ campaignId: newId, capitalUsd: "300", interestFrom: "2026-12-05" }],
    });
    await expect(
      addAccounts(deps, admin, caseId, {
        campaigns: [{ campaignId: oldId, interestFrom: "2025-12-01" }],
        newDebts: [],
      }),
    ).rejects.toMatchObject(invalid);
    await updateLegalCase(deps, admin, caseId, { stage: "trial", ratePercent: "2", exchangeRate: "10" });
    await setInterestStart(deps, admin, caseId, { campaignId: oldId, interestFrom: "2026-01-05" });
    const detail = await detailOf(caseId, "2026-12-05");
    // 330 days at 2 % on 10.000.
    expect(detail).toMatchObject({ capitalUsd: "10300.00", interestUsd: "2200.00", totalBob: "125000.00" });

    await removeCampaign(deps, admin, caseId, newId);
    await expect(removeCampaign(deps, admin, caseId, oldId)).rejects.toMatchObject({ code: "INVALID_STATE" });
    await pay(ids.customerId, "2026-12-20", "100");
    await expect(
      setInterestStart(deps, admin, caseId, { campaignId: oldId, interestFrom: "2026-02-05" }),
    ).rejects.toMatchObject(invalid);
  });

  it("withdraws a case nothing happened in, and closes one with nothing owed", async () => {
    const { ids, oldId, caseId } = await seed();
    await expect(
      closeLegalCase(legalDeps("2026-12-05"), admin, caseId, { reason: "Ya pagó todo" }),
    ).rejects.toMatchObject(invalid);
    await removeLegalCase(legalDeps("2026-12-05"), admin, caseId, { reason: "Se abrió por error" });
    expect((await listLegalCases(legalDeps(), admin, { status: "all" })).cases).toEqual([]);

    const { id } = await openLegalCase(legalDeps("2026-12-05"), admin, {
      customerId: ids.customerId,
      openedOn: "2026-12-01",
      campaigns: [{ campaignId: oldId, interestFrom: "2025-12-01" }],
      newDebts: [],
      ...TERMS,
    });
    await pay(ids.customerId, "2026-12-05", "13640");
    await expect(
      removeLegalCase(legalDeps("2026-12-05"), admin, id, { reason: "Se abrió por error" }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await closeLegalCase(legalDeps("2026-12-05"), admin, id, { reason: "Ya pagó todo" });
    expect((await detailOf(id, "2027-06-30")).totalUsd).toBe("0.00");
  });

  it("has one open case per customer and only takes campaigns the customer owes in", async () => {
    const { ids, oldId, newId } = await seed();
    const open = (customerId: string, campaignId: string, actor = admin) =>
      openLegalCase(legalDeps("2026-12-05"), actor, {
        customerId,
        openedOn: "2026-12-05",
        campaigns: [{ campaignId, interestFrom: "2025-12-01" }],
        newDebts: [],
        ...TERMS,
      });
    await expect(open(ids.customerId, newId)).rejects.toMatchObject(invalid);
    await expect(open(ids.otherId, oldId)).rejects.toMatchObject(invalid);
    await expect(open(ids.otherId, oldId, actorWithRole("sales_technician"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
