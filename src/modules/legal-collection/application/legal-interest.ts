import { z } from "zod";
import { chargeLedgerAmount, chargeRecord, type ChargeRecord } from "@/modules/collections/domain/payment";
import { postToLedger, reverseInLedger } from "@/modules/receivables/application/ledger-service";
import { posting } from "@/modules/receivables/domain/ledger";
import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { interestReason, totalDays, totalInterest, type InterestPeriod } from "../domain/daily-interest";
import { isOpenStatus } from "../domain/legal-case";
import {
  caseFiles,
  chargedThrough,
  dmy,
  fail,
  periodView,
  runningInterest,
  summarize,
  type CaseFile,
  type LegalDeps,
  type ReadDeps,
} from "./legal-ledger";
import type { InterestPeriodView } from "./legal-ports";
import { fixInterestSchema, interestStartSchema, voidInterestSchema } from "./legal-schemas";

// When interest that runs by the day becomes a figure (D74): it is charged once, and runs on from there.

export async function caseFile(
  deps: Pick<LegalDeps, "cases" | "lookups">,
  caseId: unknown,
): Promise<CaseFile> {
  const id = validateInput(z.uuid(), caseId);
  const record = await deps.cases.findById(id);
  if (!record) throw new DomainError("NOT_FOUND", { entity: "legal_case", id });
  const [file] = await caseFiles(deps, [record]);
  if (!file) throw new DomainError("NOT_FOUND", { entity: "customer", id: record.customerId });
  return file;
}

/** The case, while it is open. */
export async function openCaseFile(deps: ReadDeps, caseId: unknown) {
  const file = await caseFile(deps, caseId);
  const summary = summarize(file, deps.today());
  if (!isOpenStatus(summary.status)) throw new DomainError("INVALID_STATE", { reason: "settled" });
  return { file, summary };
}

export async function postCharge(
  deps: Pick<LegalDeps, "charges" | "ledger">,
  charge: ChargeRecord,
  actorId: string,
) {
  const created = await deps.charges.insert(charge, actorId);
  await postToLedger(
    deps.ledger,
    [
      posting({
        customerId: charge.customerId,
        campaignId: charge.campaignId,
        date: charge.chargeDate,
        kind: "charge",
        amount: chargeLedgerAmount(charge),
        source: { type: "charge", id: created.id },
      }),
    ],
    actorId,
  );
  return created;
}

/** Charges the days that ran in a campaign, at the figure given, and records that they are covered. */
export async function chargeDays(
  deps: Pick<LegalDeps, "cases" | "charges" | "ledger" | "audit">,
  file: CaseFile,
  days: {
    campaignId: string;
    from: string;
    through: string;
    periods: readonly InterestPeriod[];
    chargeDate: string;
    amount: Money;
    /** Why it isn't the computed figure. */
    reason?: string;
  },
  actorId: string,
): Promise<void> {
  const { record } = file;
  const computed = totalInterest(days.periods);
  const text = interestReason(days.periods, record.ratePercent);
  const chargeId = days.amount.isPositive()
    ? (
        await postCharge(
          deps,
          chargeRecord({
            chargeDate: days.chargeDate,
            customerId: record.customerId,
            campaignId: days.campaignId,
            concept: "interest",
            direction: "debit",
            amount: days.amount,
            reason: days.reason
              ? `${days.reason} (calculado: ${text}, US$ ${computed.toDecimalString()})`
              : `${text} · cobranza legal`,
          }),
          actorId,
        )
      ).id
    : null;
  await deps.cases.insertInterest(
    {
      caseId: record.id,
      campaignId: days.campaignId,
      chargeId,
      from: days.from,
      through: days.through,
      days: totalDays(days.periods),
      computed,
      charged: days.amount,
    },
    actorId,
  );
  await deps.audit.record({
    actorId,
    action: chargeId ? "legal.charge_interest" : "legal.waive_interest",
    entityType: "customer",
    entityId: record.customerId,
    payload: {
      caseId: record.id,
      campaignId: days.campaignId,
      chargeId,
      from: days.from,
      through: days.through,
      computedUsd: computed.toDecimalString(),
      usdAmount: days.amount.toDecimalString(),
      ...(days.reason ? { reason: days.reason } : {}),
    },
  });
}

/** Charges what has run up to a day in some campaigns of the case; days without interest stay running. */
export async function chargeRunningInterest(
  deps: Pick<LegalDeps, "cases" | "charges" | "ledger" | "audit">,
  file: CaseFile,
  day: string,
  campaignIds: readonly string[],
  actorId: string,
  /** The entries of a campaign the interest is worked out on, when they aren't all of them. */
  entriesOf?: (campaignId: string) => Parameters<typeof runningInterest>[3],
): Promise<void> {
  for (const campaign of file.campaigns) {
    if (!campaignIds.includes(campaign.id)) continue;
    const periods = runningInterest(file, campaign, day, entriesOf?.(campaign.id));
    const amount = totalInterest(periods);
    if (!amount.isPositive()) continue;
    const until = campaign.interestUntil;
    await chargeDays(
      deps,
      file,
      {
        campaignId: campaign.id,
        from: chargedThrough(file, campaign),
        through: until && until < day ? until : day,
        periods,
        chargeDate: day,
        amount,
      },
      actorId,
    );
  }
}

function campaignOf(file: CaseFile, campaignId: string) {
  const campaign = file.campaigns.find((own) => own.id === campaignId);
  if (!campaign) throw new DomainError("NOT_FOUND", { entity: "campaign", id: campaignId });
  return campaign;
}

export type InterestPreview = {
  from: string;
  through: string;
  days: number;
  usdAmount: string;
  periods: InterestPeriodView[];
};

/** What a campaign's interest gives up to a day, which can be one still to come. */
export async function previewInterest(
  deps: ReadDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<InterestPreview> {
  assertCan(actor, "legal.manage");
  const data = validateInput(z.object({ campaignId: z.uuid(), throughOn: z.iso.date() }), input);
  const file = await caseFile(deps, caseId);
  const campaign = campaignOf(file, data.campaignId);
  const periods = runningInterest(file, { ...campaign, interestUntil: null }, data.throughOn);
  return {
    from: chargedThrough(file, campaign),
    through: data.throughOn,
    days: totalDays(periods),
    usdAmount: totalInterest(periods).toDecimalString(),
    periods: periods.map(periodView),
  };
}

/**
 * Fixes a campaign's interest up to a day (D74): it is charged with today's date and never worked out
 * again. The day can be one still to come, as administration does when it closes an account ahead.
 * Another figure, set by a ruling or a deal, needs its reason; 0 waives the days. Closed, it stops
 * running after that day.
 */
export async function fixInterest(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const { file, summary } = await openCaseFile(deps, caseId);
  const data = validateInput(fixInterestSchema, input);
  if (summary.agreement?.status === "active") {
    fail("throughOn", "Con un acuerdo vigente, el interés ya quedó acordado.");
  }
  const campaign = campaignOf(file, data.campaignId);
  const from = chargedThrough(file, campaign);
  if (data.throughOn < from) fail("throughOn", `El interés ya está cargado hasta el ${dmy(from)}.`);
  const periods = runningInterest(file, { ...campaign, interestUntil: null }, data.throughOn);
  const computed = totalInterest(periods);
  if (periods.length === 0) {
    if (!data.close) fail("throughOn", "No hay interés por cargar hasta ese día.");
  } else {
    if (!computed.equals(Money.parse(data.computedUsd))) {
      fail("throughOn", "El interés cambió desde que abriste la página. Revísalo de nuevo.");
    }
    const amount = Money.parse(data.usdAmount);
    const changed = !amount.equals(computed);
    if (changed && (data.reason ?? "").length < 5) {
      fail("reason", "Explica de dónde sale el monto distinto, por ejemplo la sentencia o el acuerdo.");
    }
    await chargeDays(
      deps,
      file,
      {
        campaignId: campaign.id,
        from,
        through: data.throughOn,
        periods,
        chargeDate: deps.today(),
        amount,
        reason: changed ? data.reason : undefined,
      },
      actor.id,
    );
  }
  if (data.close) {
    await setInterestDays(deps, actor, file, campaign.id, { interestUntil: data.throughOn });
  }
}

async function setInterestDays(
  deps: Pick<LegalDeps, "cases" | "audit">,
  actor: Actor,
  file: CaseFile,
  campaignId: string,
  days: { interestFrom?: string; interestUntil?: string | null },
) {
  await deps.cases.setInterestDays(file.record.id, campaignId, days);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.set_interest_days",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: { caseId: file.record.id, campaignId, ...days },
  });
}

/** Lets a closed interest run again, from the day it was closed at. */
export async function resumeInterest(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  campaignId: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const campaign = campaignOf(file, validateInput(z.uuid(), campaignId));
  if (!campaign.interestUntil) throw new DomainError("INVALID_STATE", { reason: "running" });
  await setInterestDays(deps, actor, file, campaign.id, { interestUntil: null });
}

/** Moves the day a campaign's interest starts, while none of it became a figure. */
export async function setInterestStart(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const data = validateInput(interestStartSchema, input);
  const campaign = campaignOf(file, data.campaignId);
  if (chargedThrough(file, campaign) !== campaign.interestFrom) {
    fail("interestFrom", "Ya se cargó interés en esa campaña; deshazlo para cambiar la fecha.");
  }
  await setInterestDays(deps, actor, file, campaign.id, { interestFrom: data.interestFrom });
}

/** The last interest charged in each campaign, the only one that can be undone; none under an agreement. */
export function voidableInterest(file: CaseFile): Set<string> {
  if (file.record.closedOn || file.agreements.some((agreement) => agreement.status === "active")) {
    return new Set();
  }
  return new Set(
    file.campaigns.flatMap((campaign) => {
      const last = file.interest
        .filter((row) => row.campaignId === campaign.id && !row.isVoided)
        .toSorted((a, b) => a.through.localeCompare(b.through))
        .at(-1);
      return last && last.through === chargedThrough(file, campaign) ? [last.id] : [];
    }),
  );
}

/** Undoes the last interest charged in a campaign: the charge is voided and its days run again. */
export async function voidInterest(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  interestId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const { reason } = validateInput(voidInterestSchema, input);
  const row = file.interest.find((own) => own.id === validateInput(z.uuid(), interestId));
  if (!row || !voidableInterest(file).has(row.id)) {
    throw new DomainError("INVALID_STATE", { reason: "not_the_last_interest" });
  }
  if (row.chargeId) {
    await deps.charges.markVoided(row.chargeId, reason, actor.id);
    await reverseInLedger(deps.ledger, { type: "charge", id: row.chargeId }, deps.today(), actor.id);
  }
  await deps.cases.voidInterest(row.id, reason, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.void_interest",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: {
      caseId: file.record.id,
      campaignId: row.campaignId,
      chargeId: row.chargeId,
      usdAmount: row.charged.toDecimalString(),
      reason,
    },
  });
}
