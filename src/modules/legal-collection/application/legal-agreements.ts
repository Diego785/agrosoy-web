import { z } from "zod";
import { agreementOn, splitDebt } from "@/modules/collections/domain/interest";
import { chargeRecord } from "@/modules/collections/domain/payment";
import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { latestDay, rateText, totalInterest } from "../domain/daily-interest";
import {
  agreementInterest,
  agreementTerms,
  givenBackOf,
  interestAdjustments,
  interestThrough,
  proportionalShares,
} from "../domain/legal-case";
import { chargeRunningInterest, openCaseFile, postCharge } from "./legal-interest";
import {
  campaignEntries,
  campaignSplit,
  chargedThrough,
  dmy,
  fail,
  label,
  positive,
  runningInterest,
  type CaseFile,
  type LegalDeps,
  type ReadDeps,
} from "./legal-ledger";
import type { AgreementPeriodRecord, CampaignLabel } from "./legal-ports";
import { agreementSchema, cancelAgreementSchema } from "./legal-schemas";

/**
 * Each campaign when the agreement is signed, oldest first: the capital and interest owed without the
 * payments from that day on, which go to the installments, and the interest that ran up to it. A past
 * day still takes in the interest charged since.
 */
function owedAtAgreement(file: CaseFile, agreedOn: string) {
  return file.campaigns.map((campaign) => {
    const entries = campaignEntries(file.ledger, campaign.id).filter(
      (entry) => !(entry.kind === "payment" && entry.amount.isNegative() && entry.date >= agreedOn),
    );
    const { capital, interest } = splitDebt(
      entries,
      undefined,
      agreementOn(file.ledger.windows, file.record.customerId, campaign.id),
    );
    const running = totalInterest(runningInterest(file, campaign, agreedOn, entries));
    return {
      campaignId: campaign.id,
      campaign: label(campaign),
      entries,
      capital,
      interest: positive(interest).add(running),
      interestFrom: latestDay(agreedOn, chargedThrough(file, campaign)),
      interestUntil: campaign.interestUntil,
    };
  });
}

export type AgreementStart = {
  agreedOn: string;
  capitalUsd: string;
  interestUsd: string;
  ratePercent: string;
  exchangeRate: string;
  campaigns: (CampaignLabel & {
    capitalUsd: string;
    interestFrom: string;
    interestUntil: string | null;
  })[];
};

/**
 * What the agreement form works from: the capital and the interest owed on the day of the agreement,
 * today unless another is given, and what each campaign's interest charged ahead starts from.
 */
export async function agreementStart(
  deps: ReadDeps,
  actor: Actor,
  caseId: unknown,
  agreedOn?: unknown,
): Promise<AgreementStart> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const day = agreedOn === undefined ? deps.today() : validateInput(z.iso.date(), agreedOn);
  const owed = owedAtAgreement(file, day);
  return {
    agreedOn: day,
    capitalUsd: Money.sum(owed.map((item) => item.capital)).toDecimalString(),
    interestUsd: Money.sum(owed.map((item) => item.interest)).toDecimalString(),
    ratePercent: file.record.ratePercent,
    exchangeRate: file.record.exchangeRate.toDecimalString(),
    campaigns: owed.map((item) => ({
      ...item.campaign,
      capitalUsd: positive(item.capital).toDecimalString(),
      interestFrom: item.interestFrom,
      interestUntil: item.interestUntil,
    })),
  };
}

/**
 * Records a payment agreement (D74): the capital owed, the interest agreed and the installments. The
 * interest agreed is the interest owed that day plus the interest charged ahead, by the day, up to the
 * last capital installment; another figure needs its reason. What ran up to the agreement is charged
 * with its date, and the rest with an interest charge or a discount on interest. From that day
 * payments cover capital first, and no other interest runs until the last capital installment.
 */
export async function recordAgreement(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "legal.manage");
  const { file, summary } = await openCaseFile(deps, caseId);
  const { record } = file;
  const data = validateInput(agreementSchema, input);
  if (summary.status === "agreement") fail("agreedOn", "El caso ya tiene un acuerdo vigente.");
  if (data.agreedOn > deps.today()) fail("agreedOn", "El acuerdo no puede tener una fecha futura.");
  if (data.agreedOn < record.openedOn)
    fail("agreedOn", "El acuerdo no puede ser anterior a la apertura del caso.");

  const owed = owedAtAgreement(file, data.agreedOn);
  const capital = Money.sum(owed.map((item) => item.capital));
  if (!capital.equals(Money.parse(data.capitalUsd))) {
    fail(
      "capitalUsd",
      `El capital adeudado al ${dmy(data.agreedOn)} es US$ ${capital.toDecimalString()}. Ajusta las cuotas de capital a ese monto.`,
    );
  }
  const interestOwed = Money.sum(owed.map((item) => item.interest));
  const terms = agreementTerms({
    agreedOn: data.agreedOn,
    capital,
    interest: Money.parse(data.interestUsd),
    installments: data.installments.map((item) => ({
      dueOn: item.dueOn,
      kind: item.kind,
      amount: Money.parse(item.usdAmount),
    })),
  });
  const through = interestThrough(terms.installments)!;
  const projection = agreementInterest({
    agreedOn: terms.agreedOn,
    campaigns: owed.map((item) => ({ ...item, capital: positive(item.capital) })),
    installments: terms.installments,
    ratePercent: record.ratePercent,
  });
  const projected = totalInterest(projection);
  const computed = interestOwed.add(projected);
  const changed = !terms.interest.equals(computed);
  const interestReason = changed ? (data.interestReason ?? "") : "";
  if (changed && interestReason.length < 5) {
    fail(
      "interestReason",
      `El interés calculado es US$ ${computed.toDecimalString()}. Explica de dónde sale el monto distinto, por ejemplo lo que negoció el abogado.`,
    );
  }

  await chargeRunningInterest(
    deps,
    file,
    terms.agreedOn,
    owed.map((item) => item.campaignId),
    actor.id,
    (campaignId) => owed.find((item) => item.campaignId === campaignId)!.entries,
  );

  const ahead = positive(terms.interest.subtract(interestOwed));
  const shares = proportionalShares(
    ahead,
    projection.map((period) => period.amount),
  );
  const periods: AgreementPeriodRecord[] = projection.map((period, index) => ({
    campaignId: period.campaignId,
    from: period.from,
    to: period.to,
    days: period.days,
    base: period.base,
    computed: period.amount,
    charged: shares[index]!,
  }));
  // Charged ahead in each campaign by its days; a figure agreed with no days to spread it on, or below
  // what was owed, goes to the oldest campaigns.
  const byCampaign = [...Map.groupBy(periods, (period) => period.campaignId)].map(([campaignId, own]) => ({
    campaignId,
    amount: Money.sum(own.map((period) => period.charged)),
    direction: "debit" as const,
  }));
  const adjustments =
    ahead.isPositive() && projected.isPositive()
      ? byCampaign.filter((adjustment) => adjustment.amount.isPositive())
      : interestAdjustments(owed, terms.interest);
  const reason = changed
    ? `Acuerdo de pago del ${dmy(terms.agreedOn)}: interés acordado US$ ${terms.interest.toDecimalString()} (calculado US$ ${computed.toDecimalString()}). ${interestReason}`
    : `Interés del acuerdo de pago del ${dmy(terms.agreedOn)}: ${rateText(record.ratePercent)} % mensual hasta el ${dmy(through)}`;
  const adjustmentChargeIds: string[] = [];
  for (const adjustment of adjustments) {
    const created = await postCharge(
      deps,
      chargeRecord({
        chargeDate: terms.agreedOn,
        customerId: record.customerId,
        campaignId: adjustment.campaignId,
        concept: adjustment.direction === "credit" ? "interest_discount" : "interest",
        direction: adjustment.direction,
        amount: adjustment.amount,
        reason,
      }),
      actor.id,
    );
    adjustmentChargeIds.push(created.id);
  }
  const created = await deps.cases.insertAgreement(
    record.id,
    {
      ...terms,
      interestOwed,
      projected,
      interestThrough: through,
      interestReason: changed ? interestReason : null,
      periods,
      adjustmentChargeIds,
      notes: data.notes,
    },
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.record_agreement",
    entityType: "customer",
    entityId: record.customerId,
    payload: {
      caseId: record.id,
      agreementId: created.id,
      agreedOn: terms.agreedOn,
      capitalUsd: capital.toDecimalString(),
      interestUsd: terms.interest.toDecimalString(),
      interestOwedUsd: interestOwed.toDecimalString(),
      projectedUsd: projected.toDecimalString(),
      interestThrough: through,
      installments: terms.installments.length,
      ...(changed ? { reason: interestReason } : {}),
    },
  });
  return created;
}

/**
 * Cancels the standing agreement because the customer didn't keep it (D74): what was paid stays as it
 * was, payments go back to covering interest first, and interest runs again from today on the capital
 * actually owed. The interest charged ahead for the days still to come is taken off with a discount on
 * interest, never more than the interest still owed.
 */
export async function cancelAgreement(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<{ givenBackUsd: string }> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const { record } = file;
  const { reason } = validateInput(cancelAgreementSchema, input);
  const agreement = file.agreements.find((item) => item.status === "active");
  if (!agreement) throw new DomainError("INVALID_STATE", { reason: "no_agreement" });
  const today = deps.today();

  const due = Money.sum(agreement.periods.map((period) => givenBackOf(period, today)));
  let givenBack = Money.zero();
  const givenBackChargeIds: string[] = [];
  if (due.isPositive()) {
    const owed = file.campaigns.map((campaign) => ({
      campaignId: campaign.id,
      interest: positive(campaignSplit(file.ledger, campaign.id).interest),
    }));
    const target = positive(Money.sum(owed.map((item) => item.interest)).subtract(due));
    for (const credit of interestAdjustments(owed, target)) {
      const created = await postCharge(
        deps,
        chargeRecord({
          chargeDate: today,
          customerId: record.customerId,
          campaignId: credit.campaignId,
          concept: "interest_discount",
          direction: "credit",
          amount: credit.amount,
          reason: `Anulación del acuerdo de pago del ${dmy(agreement.agreedOn)}: interés cobrado por adelantado del ${dmy(today)} al ${dmy(agreement.interestThrough)}`,
        }),
        actor.id,
      );
      givenBackChargeIds.push(created.id);
      givenBack = givenBack.add(credit.amount);
    }
  }
  await deps.cases.cancelAgreement(
    agreement.id,
    { cancelledOn: today, reason, givenBack, givenBackChargeIds },
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.cancel_agreement",
    entityType: "customer",
    entityId: record.customerId,
    payload: {
      caseId: record.id,
      agreementId: agreement.id,
      reason,
      givenBackUsd: givenBack.toDecimalString(),
    },
  });
  return { givenBackUsd: givenBack.toDecimalString() };
}
