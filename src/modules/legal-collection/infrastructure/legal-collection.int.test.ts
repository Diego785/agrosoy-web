import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { collectionDeps, seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { recordPayment } from "@/modules/collections/application/collection-use-cases";
import { pendingInterest, updateInterestSettings } from "@/modules/collections/application/late-interest";
import { recordOpeningBalance } from "@/modules/collections/application/opening-balances";
import { drizzleChargeRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { drizzleLateInterestRepository } from "@/modules/collections/infrastructure/drizzle-late-interest-repository";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import {
  cancelAgreement,
  chargePastInterest,
  getLegalCase,
  openLegalCase,
  recordAgreement,
  type LegalDeps,
} from "../application/legal-use-cases";
import { drizzleLegalCaseRepository, drizzleLegalLookups } from "./drizzle-legal-repository";

const admin = actorWithRole("admin");

const legal = (today: string): LegalDeps => ({
  cases: drizzleLegalCaseRepository(testDb),
  lookups: drizzleLegalLookups(testDb),
  charges: drizzleChargeRepository(testDb),
  ledger: drizzleLedgerRepository(testDb),
  decisions: drizzleLateInterestRepository(testDb),
  settings: drizzleSettingsStore(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => today,
});

const interestDeps = (today: string) => ({
  interest: drizzleLateInterestRepository(testDb),
  charges: drizzleChargeRepository(testDb),
  ledger: drizzleLedgerRepository(testDb),
  settings: drizzleSettingsStore(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => today,
});

/** Winter 2025 (due 30/11/2025) with Roberto still owing US$ 10.000 in it, and an open case. */
async function seed() {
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
  const { id: caseId } = await openLegalCase(legal("2026-12-05"), admin, {
    customerId: ids.customerId,
    openedOn: "2026-12-01",
    campaignIds: [oldId],
    fileNumber: "123/2026",
  });
  return { ids, oldId, caseId };
}

const chargeComputed = async (caseId: string, today = "2026-12-05") => {
  const { pendingPastInterest } = await getLegalCase(legal(today), admin, caseId);
  return chargePastInterest(legal(today), admin, caseId, {
    lines: pendingPastInterest.map((preview) => ({
      campaignId: preview.id,
      computedUsd: preview.usdAmount,
      usdAmount: preview.usdAmount,
    })),
  });
};

type Line = { dueOn: string; kind: "capital" | "interest"; usdAmount: string };

/**
 * Capital US$ 10.000 in two installments, January and February. The interest computed is the
 * US$ 3.300 owed plus December and January on 10.000 and February on 5.000: US$ 4.050.
 */
const agree = (
  caseId: string,
  interestUsd = "4050",
  extra: { installments?: Line[]; interestReason?: string } = {},
) =>
  recordAgreement(legal("2026-12-05"), admin, caseId, {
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

const pay = (customerId: string, paymentDate: string, amount: string) =>
  recordPayment(collectionDeps(paymentDate), admin, {
    customerId,
    paymentDate,
    amount,
    exchangeRate: "6.96",
    currency: "USD",
    method: "transfer",
    target: "oldest_debt",
  });

const robertoProposals = async (today: string) =>
  (await pendingInterest(interestDeps(today), admin)).proposals
    .filter((proposal) => proposal.customer.name === "Roberto Mamani")
    .map((proposal) => [proposal.month, proposal.baseUsd, proposal.usdAmount]);

const startInterest = () =>
  updateInterestSettings(interestDeps("2026-11-11"), admin, {
    ratePercent: "3",
    graceDays: "30",
    startsOn: "2026-11-01",
  });

describe("legal collection (D74)", () => {
  it("charges the interest of the past months at once and late interest doesn't propose them again", async () => {
    const { caseId } = await seed();
    const before = await getLegalCase(legal("2026-12-05"), admin, caseId);
    // Due 30/11/2025 with 30 days' grace: January to November 2026, 3 % of US$ 10.000 each.
    expect(before.pendingPastInterest).toHaveLength(1);
    expect(before.pendingPastInterest[0]!.months).toHaveLength(11);
    expect(before.pendingPastInterest[0]!.usdAmount).toBe("3300.00");

    expect(await chargeComputed(caseId)).toEqual({ charged: 1, waived: 0 });
    const after = await getLegalCase(legal("2026-12-05"), admin, caseId);
    expect(after.pendingPastInterest).toEqual([]);
    expect(after.pastInterest).toMatchObject([{ months: 11, chargedUsd: "3300.00", chargeVoided: false }]);
    expect([after.capitalUsd, after.interestUsd]).toEqual(["10000.00", "3300.00"]);

    await startInterest();
    // November was charged with the past months; December is the first one late interest proposes.
    expect(await robertoProposals("2027-01-01")).toEqual([["2026-12", "10000.00", "300.00"]]);
  });

  it("asks for a reason to charge another figure, and a different list fails", async () => {
    const { caseId, oldId } = await seed();
    await expect(
      chargePastInterest(legal("2026-12-05"), admin, caseId, {
        lines: [{ campaignId: oldId, computedUsd: "3300", usdAmount: "1500" }],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      chargePastInterest(legal("2026-12-05"), admin, caseId, {
        lines: [{ campaignId: oldId, computedUsd: "3000", usdAmount: "3000" }],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await chargePastInterest(legal("2026-12-05"), admin, caseId, {
      lines: [{ campaignId: oldId, computedUsd: "3300", usdAmount: "1500" }],
      reason: "Fijado en la sentencia",
    });
    const detail = await getLegalCase(legal("2026-12-05"), admin, caseId);
    expect(detail.interestUsd).toBe("1500.00");
    expect(detail.pastInterest).toMatchObject([{ computedUsd: "3300.00", chargedUsd: "1500.00" }]);
  });

  it("records an agreement only after the past months, with the interest owed plus the months charged ahead", async () => {
    const { caseId } = await seed();
    await expect(agree(caseId)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await chargeComputed(caseId);
    await agree(caseId);
    const detail = await getLegalCase(legal("2026-12-05"), admin, caseId);
    expect(detail.status).toBe("agreement");
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["10000.00", "4050.00"]);
    expect(detail.agreement).toMatchObject({
      interestOwedUsd: "3300.00",
      projectedUsd: "750.00",
      interestThrough: "2027-02",
      interestReason: null,
    });
    expect(detail.agreement!.months.map((month) => [month.month, month.baseUsd, month.chargedUsd])).toEqual([
      ["2026-12", "10000.00", "300.00"],
      ["2027-01", "10000.00", "300.00"],
      ["2027-02", "5000.00", "150.00"],
    ]);
  });

  it("asks for a reason to agree another figure; a lower one is a discount and charges no month ahead", async () => {
    const { caseId } = await seed();
    await chargeComputed(caseId);
    await expect(agree(caseId, "2000")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await agree(caseId, "2000", { interestReason: "Negociado por el abogado" });
    const detail = await getLegalCase(legal("2026-12-05"), admin, caseId);
    expect(detail.interestUsd).toBe("2000.00");
    expect(detail.agreement!.interestReason).toBe("Negociado por el abogado");
    expect(detail.agreement!.months.map((month) => month.chargedUsd)).toEqual(["0.00", "0.00", "0.00"]);
  });

  it("takes payments to capital first while the agreement stands, and no interest runs through its months", async () => {
    const { ids, caseId } = await seed();
    await chargeComputed(caseId);
    await agree(caseId);
    await pay(ids.customerId, "2026-12-10", "6000");

    const detail = await getLegalCase(legal("2027-01-20"), admin, caseId);
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["4000.00", "4050.00"]);
    expect(detail.agreement!.installments.map((item) => [item.status, item.paidUsd])).toEqual([
      ["paid", "5000.00"],
      ["partial", "1000.00"],
      ["pending", "0.00"],
    ]);

    await startInterest();
    expect(await robertoProposals("2027-03-01")).toEqual([]);
  });

  it("runs monthly interest again after the month of the last capital installment if capital is still owed", async () => {
    const { ids, caseId } = await seed();
    await chargeComputed(caseId);
    // December on 10.000 and January on 5.000: US$ 3.300 + 450.
    await agree(caseId, "3750", {
      installments: [
        { dueOn: "2026-12-20", kind: "capital", usdAmount: "5000" },
        { dueOn: "2027-01-05", kind: "capital", usdAmount: "5000" },
        { dueOn: "2027-02-05", kind: "interest", usdAmount: "3750" },
      ],
    });
    await pay(ids.customerId, "2026-12-20", "5000");

    await startInterest();
    expect(await robertoProposals("2027-03-01")).toEqual([["2027-02", "5000.00", "150.00"]]);
  });

  it("on cancellation gives back the months charged ahead that hadn't passed, and interest runs again", async () => {
    const { ids, caseId } = await seed();
    await chargeComputed(caseId);
    await agree(caseId);
    await pay(ids.customerId, "2026-12-10", "6000");
    expect(
      await cancelAgreement(legal("2027-01-20"), admin, caseId, { reason: "No pagó la segunda cuota" }),
    ).toEqual({ givenBackUsd: "150.00" });
    await pay(ids.customerId, "2027-01-25", "500");

    const detail = await getLegalCase(legal("2027-01-25"), admin, caseId);
    expect(detail.status).toBe("defaulted");
    // February's US$ 150 taken off, and the payment covered interest first.
    expect([detail.capitalUsd, detail.interestUsd]).toEqual(["4000.00", "3400.00"]);
    expect(detail.agreement!.givenBackUsd).toBe("150.00");

    await startInterest();
    // December and January stay charged with the agreement; February runs on the capital owed.
    expect(await robertoProposals("2027-03-01")).toEqual([["2027-02", "4000.00", "120.00"]]);
  });

  it("opens a case only with campaigns the customer owes, one open case at a time", async () => {
    const { ids, oldId } = await seed();
    await expect(
      openLegalCase(legal("2026-12-05"), admin, {
        customerId: ids.customerId,
        openedOn: "2026-12-05",
        campaignIds: [oldId],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      openLegalCase(legal("2026-12-05"), actorWithRole("sales_technician"), {
        customerId: ids.otherId,
        openedOn: "2026-12-05",
        campaignIds: [oldId],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
