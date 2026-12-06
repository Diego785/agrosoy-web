import { z } from "zod";
import type {
  ChargeRepository,
  LateInterestRepository,
} from "@/modules/collections/application/collection-ports";
import { readInterestSettings } from "@/modules/collections/application/late-interest";
import {
  addDays,
  agreementOn,
  monthInAgreement,
  nextMonth,
  splitDebt,
  standingEntries,
  type AgreementWindow,
  type InterestEntry,
} from "@/modules/collections/domain/interest";
import { chargeLedgerAmount, chargeRecord, type ChargeRecord } from "@/modules/collections/domain/payment";
import type { LedgerRepository } from "@/modules/receivables/application/ledger-ports";
import { postToLedger } from "@/modules/receivables/application/ledger-service";
import { posting } from "@/modules/receivables/domain/ledger";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import type { SettingsStore } from "@/shared/application/settings-store";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import {
  agreementInterestMonths,
  agreementTerms,
  caseStatus,
  installmentProgress,
  interestAdjustments,
  interestThrough,
  isOpenStatus,
  monthRange,
  monthsGivenBack,
  pastInterestMonths,
  pastInterestReason,
  proportionalShares,
  type CaseStatus,
  type PastInterestMonth,
} from "../domain/legal-case";
import type {
  AgreementRecord,
  AgreementView,
  CampaignLabel,
  CaseCampaignView,
  InstallmentView,
  LegalCampaign,
  LegalCaseDetail,
  LegalCaseRecord,
  LegalCaseRepository,
  LegalCaseSummary,
  LegalCustomer,
  LegalLookups,
  OwedCampaignView,
  PastInterestPreview,
} from "./legal-ports";
import {
  agreementSchema,
  cancelAgreementSchema,
  caseListSchema,
  closeCaseSchema,
  openCaseSchema,
  pastInterestSchema,
  updateCaseSchema,
} from "./legal-schemas";

export type LegalDeps = {
  cases: LegalCaseRepository;
  lookups: LegalLookups;
  charges: Pick<ChargeRepository, "insert">;
  ledger: LedgerRepository;
  /** Past interest is recorded as decided, so late interest never proposes those months again (D38). */
  decisions: Pick<LateInterestRepository, "record">;
  settings: SettingsStore;
  audit: AuditTrail;
  /** Today's business date in Bolivia. */
  today: () => string;
};

type ReadDeps = Pick<LegalDeps, "cases" | "lookups" | "settings" | "today">;

const fail = (field: string, message: string): never => {
  throw new DomainError("VALIDATION_FAILED", { fieldErrors: { [field]: [message] } });
};

const LIST_CHANGED =
  "Los montos cambiaron desde que abriste la página (un pago o un cargo nuevo). Revísalos de nuevo.";

/** "2026-12-10" as "10/12/2026", for the reasons stored with charges. */
const dmy = (isoDate: string) => isoDate.split("-").toReversed().join("/");

const label = (campaign: LegalCampaign): CampaignLabel => ({
  id: campaign.id,
  season: campaign.season,
  year: campaign.year,
});

/** One customer's ledger as legal collection reads it: standing entries, agreements, extensions. */
type CustomerLedger = {
  customerId: string;
  standing: InterestEntry[];
  windows: AgreementWindow[];
  extensionOf: Map<string, string>;
  decided: Set<string>;
};

// One query at a time: the commands run inside a transaction, on a single connection.
async function customerLedger(
  deps: Pick<LegalDeps, "cases" | "lookups">,
  customerId: string,
): Promise<CustomerLedger> {
  const standing = standingEntries(await deps.lookups.entries(customerId));
  const windows = await deps.cases.windows([customerId]);
  const extensions = await deps.lookups.extensions(customerId);
  const decided = await deps.lookups.decidedMonths(customerId);
  return {
    customerId,
    standing,
    windows,
    extensionOf: new Map(extensions.map((extension) => [extension.campaignId, extension.dueOn])),
    decided,
  };
}

function campaignEntries(ledger: CustomerLedger, campaignId: string) {
  return ledger.standing.filter((entry) => entry.campaignId === campaignId);
}

/** Capital and interest owed in a campaign, payments under an agreement covering capital first (D69). */
function campaignSplit(ledger: CustomerLedger, campaignId: string, upTo?: string) {
  return splitDebt(
    campaignEntries(ledger, campaignId),
    upTo,
    agreementOn(ledger.windows, ledger.customerId, campaignId),
  );
}

function dueOnOf(ledger: CustomerLedger, campaign: LegalCampaign): string {
  const extension = ledger.extensionOf.get(campaign.id);
  return extension && extension > campaign.dueOn ? extension : campaign.dueOn;
}

function campaignView(ledger: CustomerLedger, campaign: LegalCampaign): CaseCampaignView {
  const { capital, interest } = campaignSplit(ledger, campaign.id);
  return {
    ...label(campaign),
    dueOn: dueOnOf(ledger, campaign),
    capitalUsd: capital.toDecimalString(),
    interestUsd: interest.toDecimalString(),
    totalUsd: capital.add(interest).toDecimalString(),
  };
}

/** What the customer paid toward the agreement: payments from its day until a cancellation. */
function paidUnder(ledger: CustomerLedger, agreement: AgreementRecord, campaignIds: readonly string[]) {
  let capital = Money.zero();
  let interest = Money.zero();
  for (const campaignId of campaignIds) {
    const { payments } = campaignSplit(ledger, campaignId);
    for (const entry of campaignEntries(ledger, campaignId)) {
      if (entry.kind !== "payment" || !entry.amount.isNegative()) continue;
      if (entry.date < agreement.agreedOn) continue;
      if (agreement.cancelledOn && entry.date >= agreement.cancelledOn) continue;
      const split = payments.get(entry.id);
      if (!split) continue;
      capital = capital.add(split.toCapital);
      interest = interest.add(split.toInterest);
    }
  }
  return { capital, interest };
}

function agreementView(
  ledger: CustomerLedger,
  agreement: AgreementRecord,
  campaignIds: readonly string[],
  today: string,
): AgreementView {
  const paid = paidUnder(ledger, agreement, campaignIds);
  const progress = installmentProgress(agreement.installments, paid, today);
  return {
    id: agreement.id,
    agreedOn: agreement.agreedOn,
    capitalUsd: agreement.capital.toDecimalString(),
    interestUsd: agreement.interest.toDecimalString(),
    interestOwedUsd: agreement.interestOwed.toDecimalString(),
    projectedUsd: agreement.projected.toDecimalString(),
    interestThrough: agreement.interestThrough,
    interestReason: agreement.interestReason,
    months: agreement.months.map((month) => ({
      month: month.month,
      baseUsd: month.base.toDecimalString(),
      computedUsd: month.computed.toDecimalString(),
      chargedUsd: month.charged.toDecimalString(),
    })),
    notes: agreement.notes,
    status: agreement.status,
    cancelledOn: agreement.cancelledOn,
    cancelReason: agreement.cancelReason,
    givenBackUsd: agreement.givenBack?.toDecimalString() ?? null,
    installments: progress.map((item): InstallmentView => ({
      dueOn: item.dueOn,
      kind: item.kind,
      usdAmount: item.amount.toDecimalString(),
      paidUsd: item.paid.toDecimalString(),
      status: item.status,
    })),
    paidCapitalUsd: paid.capital.toDecimalString(),
    paidInterestUsd: paid.interest.toDecimalString(),
  };
}

function summarize(
  record: LegalCaseRecord,
  customer: LegalCustomer,
  campaignById: Map<string, LegalCampaign>,
  ledger: CustomerLedger,
  agreements: readonly AgreementRecord[],
  today: string,
): LegalCaseSummary {
  const campaigns = record.campaignIds
    .flatMap((id) => campaignById.get(id) ?? [])
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((campaign) => campaignView(ledger, campaign));
  const latest = agreements.at(-1);
  const agreement = latest ? agreementView(ledger, latest, record.campaignIds, today) : null;
  const fullyPaid = !!agreement && agreement.installments.every((item) => item.status === "paid");
  const status = caseStatus({
    closedOn: record.closedOn,
    agreement: latest ? { status: latest.status, fullyPaid } : null,
  });
  const standing = agreement?.status === "active" ? agreement.installments : [];
  const sum = (pick: (campaign: CaseCampaignView) => string) =>
    Money.sum(campaigns.map((campaign) => Money.parse(pick(campaign)))).toDecimalString();
  return {
    id: record.id,
    status,
    openedOn: record.openedOn,
    closedOn: record.closedOn,
    fileNumber: record.fileNumber,
    filedOn: record.filedOn,
    lawyer: record.lawyer,
    notes: record.notes,
    customer: {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      technicianId: customer.technicianId,
      technicianName: customer.technicianName,
    },
    campaigns,
    capitalUsd: sum((campaign) => campaign.capitalUsd),
    interestUsd: sum((campaign) => campaign.interestUsd),
    totalUsd: sum((campaign) => campaign.totalUsd),
    agreement,
    overdueInstallments: standing.filter((item) => item.status === "overdue").length,
    nextInstallment: standing.find((item) => item.status !== "paid") ?? null,
  };
}

/** Every case with its figures, worked out from the ledger on each visit (D69). */
async function caseSummaries(
  deps: ReadDeps,
  records: readonly LegalCaseRecord[],
): Promise<LegalCaseSummary[]> {
  if (records.length === 0) return [];
  const today = deps.today();
  const customers = await deps.lookups.customers([...new Set(records.map((record) => record.customerId))]);
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const campaignById = new Map((await deps.lookups.campaigns()).map((campaign) => [campaign.id, campaign]));
  const agreementsOf = Map.groupBy(
    await deps.cases.agreements(records.map((record) => record.id)),
    (agreement) => agreement.caseId,
  );
  const ledgers = new Map<string, CustomerLedger>();
  const summaries: LegalCaseSummary[] = [];
  for (const record of records) {
    const customer = customerById.get(record.customerId);
    if (!customer) continue;
    let ledger = ledgers.get(record.customerId);
    if (!ledger) {
      ledger = await customerLedger(deps, record.customerId);
      ledgers.set(record.customerId, ledger);
    }
    summaries.push(
      summarize(record, customer, campaignById, ledger, agreementsOf.get(record.id) ?? [], today),
    );
  }
  return summaries;
}

/** Overdue installments first, then by customer. */
const byUrgency = (a: LegalCaseSummary, b: LegalCaseSummary) =>
  b.overdueInstallments - a.overdueInstallments || a.customer.name.localeCompare(b.customer.name, "es");

export async function listLegalCases(
  deps: ReadDeps,
  actor: Actor,
  input: unknown,
): Promise<{ status: z.infer<typeof caseListSchema>["status"]; cases: LegalCaseSummary[] }> {
  assertCan(actor, "legal.manage");
  const { status } = validateInput(caseListSchema, input);
  const summaries = await caseSummaries(deps, await deps.cases.list());
  return {
    status,
    cases: summaries
      .filter((summary) =>
        status === "all"
          ? true
          : status === "open"
            ? isOpenStatus(summary.status)
            : summary.status === status,
      )
      .toSorted(byUrgency),
  };
}

/** Every case, for report 16 (D69). */
export async function allLegalCases(deps: ReadDeps): Promise<LegalCaseSummary[]> {
  return (await caseSummaries(deps, await deps.cases.list())).toSorted(byUrgency);
}

async function existingCase(deps: Pick<LegalDeps, "cases">, caseId: unknown): Promise<LegalCaseRecord> {
  const id = validateInput(z.uuid(), caseId);
  const record = await deps.cases.findById(id);
  if (!record) throw new DomainError("NOT_FOUND", { entity: "legal_case", id });
  return record;
}

/** The past interest each campaign of the case can still charge, month by month. */
function pendingPastInterest(
  ledger: CustomerLedger,
  campaigns: readonly LegalCampaign[],
  settings: { ratePercent: string; graceDays: number },
  today: string,
): (PastInterestPreview & { rows: PastInterestMonth[] })[] {
  return campaigns.flatMap((campaign) => {
    const dueOn = dueOnOf(ledger, campaign);
    const rows = pastInterestMonths({
      entries: campaignEntries(ledger, campaign.id),
      dueOn,
      settings,
      decided: new Set(
        [...ledger.decided]
          .filter((key) => key.startsWith(`${campaign.id}|`))
          .map((key) => key.split("|")[1]!),
      ),
      covered: monthInAgreement(ledger.windows, ledger.customerId, campaign.id),
      capitalFirstOn: agreementOn(ledger.windows, ledger.customerId, campaign.id),
      today,
    });
    if (rows.length === 0) return [];
    return [
      {
        ...label(campaign),
        dueOn,
        months: rows.map((row) => ({
          month: row.month,
          baseUsd: row.base.toDecimalString(),
          usdAmount: row.amount.toDecimalString(),
        })),
        usdAmount: Money.sum(rows.map((row) => row.amount)).toDecimalString(),
        rows,
      },
    ];
  });
}

export async function getLegalCase(deps: ReadDeps, actor: Actor, caseId: unknown): Promise<LegalCaseDetail> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const [summary] = await caseSummaries(deps, [record]);
  if (!summary) throw new DomainError("NOT_FOUND", { entity: "customer", id: record.customerId });
  const settings = await readInterestSettings(deps.settings);
  const campaigns = await deps.lookups.campaigns();
  const campaignById = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const own = record.campaignIds.flatMap((id) => campaignById.get(id) ?? []);
  const ledger = await customerLedger(deps, record.customerId);
  const agreements = await deps.cases.agreements([record.id]);
  const pastInterest = await deps.cases.pastInterest([record.id]);
  const open = isOpenStatus(summary.status);
  return {
    ...summary,
    closeReason: record.closeReason,
    ratePercent: settings.ratePercent,
    pastInterest: pastInterest.flatMap((row) => {
      const campaign = campaignById.get(row.campaignId);
      if (!campaign) return [];
      return [
        {
          ...label(campaign),
          chargeId: row.chargeId,
          chargeVoided: row.chargeVoided,
          fromMonth: row.fromMonth,
          toMonth: row.toMonth,
          months: row.months,
          computedUsd: row.computed.toDecimalString(),
          chargedUsd: row.charged.toDecimalString(),
        },
      ];
    }),
    pendingPastInterest: open
      ? pendingPastInterest(ledger, own, settings, deps.today()).map((preview) => ({
          id: preview.id,
          season: preview.season,
          year: preview.year,
          dueOn: preview.dueOn,
          months: preview.months,
          usdAmount: preview.usdAmount,
        }))
      : [],
    earlierAgreements: agreements
      .slice(0, -1)
      .map((agreement) => agreementView(ledger, agreement, record.campaignIds, deps.today()))
      .toReversed(),
  };
}

/** The customers a case can be opened for, inactive ones too. */
export async function caseCustomerOptions(
  deps: Pick<LegalDeps, "lookups">,
  actor: Actor,
): Promise<{ id: string; code: number; name: string; isActive: boolean }[]> {
  assertCan(actor, "legal.manage");
  return deps.lookups.customerOptions();
}

/** The campaigns a customer owes in, to open a case with them; those in another open case are marked. */
export async function owedCampaigns(
  deps: ReadDeps,
  actor: Actor,
  customerId: unknown,
): Promise<{ customer: LegalCustomer; campaigns: OwedCampaignView[]; openCaseId: string | null }> {
  assertCan(actor, "legal.manage");
  const id = validateInput(z.uuid(), customerId);
  const [customer] = await deps.lookups.customers([id]);
  if (!customer) throw new DomainError("NOT_FOUND", { entity: "customer", id });
  const ledger = await customerLedger(deps, id);
  const openCases = (await caseSummaries(deps, await deps.cases.list(id))).filter((summary) =>
    isOpenStatus(summary.status),
  );
  const inCase = new Set(openCases.flatMap((summary) => summary.campaigns.map((campaign) => campaign.id)));
  const today = deps.today();
  const campaigns = (await deps.lookups.campaigns())
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
    .flatMap((campaign): OwedCampaignView[] => {
      const { capital, interest } = campaignSplit(ledger, campaign.id);
      const total = capital.add(interest);
      if (!total.isPositive()) return [];
      const dueOn = dueOnOf(ledger, campaign);
      return [
        {
          ...label(campaign),
          dueOn,
          isOverdue: dueOn < today,
          totalUsd: total.toDecimalString(),
          inCase: inCase.has(campaign.id),
        },
      ];
    });
  return { customer, campaigns, openCaseId: openCases[0]?.id ?? null };
}

async function assertCampaignsOwed(
  deps: ReadDeps,
  customerId: string,
  campaignIds: readonly string[],
  exceptCaseId: string | null,
) {
  const ledger = await customerLedger(deps, customerId);
  const known = new Set((await deps.lookups.campaigns()).map((campaign) => campaign.id));
  const others = (await caseSummaries(deps, await deps.cases.list(customerId))).filter(
    (summary) => summary.id !== exceptCaseId && isOpenStatus(summary.status),
  );
  const taken = new Set(others.flatMap((summary) => summary.campaigns.map((campaign) => campaign.id)));
  for (const campaignId of campaignIds) {
    if (!known.has(campaignId)) fail("campaignIds", "Elige campañas de la lista.");
    if (taken.has(campaignId))
      fail("campaignIds", "Una de esas campañas ya está en otro caso abierto del cliente.");
    const { capital, interest } = campaignSplit(ledger, campaignId);
    if (!capital.add(interest).isPositive())
      fail("campaignIds", "El cliente no debe nada en una de esas campañas.");
  }
  return others;
}

/** Opens a case for a customer's overdue campaigns (D69); a customer has one open case at a time. */
export async function openLegalCase(deps: LegalDeps, actor: Actor, input: unknown): Promise<{ id: string }> {
  assertCan(actor, "legal.manage");
  const data = validateInput(openCaseSchema, input);
  const [customer] = await deps.lookups.customers([data.customerId]);
  if (!customer) fail("customerId", "Elige el cliente.");
  if (data.openedOn > deps.today()) fail("openedOn", "El caso no puede abrirse en una fecha futura.");
  const campaignIds = [...new Set(data.campaignIds)];
  const others = await assertCampaignsOwed(deps, data.customerId, campaignIds, null);
  if (others.length > 0)
    fail("customerId", "El cliente ya tiene un caso abierto. Agrega las campañas a ese caso.");

  const created = await deps.cases.insert(
    {
      customerId: data.customerId,
      openedOn: data.openedOn,
      fileNumber: data.fileNumber,
      filedOn: data.filedOn,
      lawyer: data.lawyer,
      notes: data.notes,
      campaignIds,
    },
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.open_case",
    entityType: "customer",
    entityId: data.customerId,
    payload: { caseId: created.id, campaignIds, fileNumber: data.fileNumber, name: customer!.name },
  });
  return created;
}

/** The case's details; its campaigns too while no agreement stands. */
export async function updateLegalCase(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const data = validateInput(updateCaseSchema, input);
  const [summary] = await caseSummaries(deps, [record]);
  if (!summary || !isOpenStatus(summary.status))
    throw new DomainError("INVALID_STATE", { reason: "settled" });
  const details = {
    fileNumber: data.fileNumber,
    filedOn: data.filedOn,
    lawyer: data.lawyer,
    notes: data.notes,
  };
  await deps.cases.update(record.id, details);
  let campaignIds: string[] | undefined;
  if (data.campaignIds) {
    campaignIds = [...new Set(data.campaignIds)];
    const changed =
      campaignIds.length !== record.campaignIds.length ||
      campaignIds.some((id) => !record.campaignIds.includes(id));
    if (changed) {
      if (summary.status === "agreement") {
        fail("campaignIds", "Con un acuerdo vigente, las campañas no cambian. Anula el acuerdo primero.");
      }
      const added = campaignIds.filter((id) => !record.campaignIds.includes(id));
      await assertCampaignsOwed(deps, record.customerId, added, record.id);
      await deps.cases.setCampaigns(record.id, campaignIds);
    } else {
      campaignIds = undefined;
    }
  }
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.update_case",
    entityType: "customer",
    entityId: record.customerId,
    payload: { caseId: record.id, ...details, ...(campaignIds ? { campaignIds } : {}) },
  });
}

async function postCharge(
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

/**
 * Charges the interest the case's campaigns earned before it, one charge per campaign dated today,
 * and records each month as decided (D38, D69). Administration can charge another figure, set by a
 * ruling or an agreement, with its reason; 0 waives the months.
 */
export async function chargePastInterest(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<{ charged: number; waived: number }> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const data = validateInput(pastInterestSchema, input);
  const [summary] = await caseSummaries(deps, [record]);
  if (!summary || !isOpenStatus(summary.status))
    throw new DomainError("INVALID_STATE", { reason: "settled" });
  const settings = await readInterestSettings(deps.settings);
  const campaigns = (await deps.lookups.campaigns()).filter((campaign) =>
    record.campaignIds.includes(campaign.id),
  );
  const today = deps.today();
  const ledger = await customerLedger(deps, record.customerId);
  const previews = new Map(
    pendingPastInterest(ledger, campaigns, settings, today).map((preview) => [preview.id, preview]),
  );

  const lines = data.lines.map((line) => {
    const preview = previews.get(line.campaignId);
    if (!preview || preview.usdAmount !== Money.parse(line.computedUsd).toDecimalString())
      fail("lines", LIST_CHANGED);
    const amount = Money.parse(line.usdAmount);
    const changed = !amount.equals(Money.parse(preview!.usdAmount));
    if (changed && (data.reason ?? "").length < 5) {
      fail("reason", "Explica de dónde sale el monto distinto, por ejemplo la sentencia o el acuerdo.");
    }
    return { preview: preview!, amount, changed };
  });

  let charged = 0;
  let waived = 0;
  for (const { preview, amount, changed } of lines) {
    const computedReason = pastInterestReason(preview.rows, settings.ratePercent);
    let chargeId: string | null = null;
    if (amount.isPositive()) {
      const created = await postCharge(
        deps,
        chargeRecord({
          chargeDate: today,
          customerId: record.customerId,
          campaignId: preview.id,
          concept: "interest",
          direction: "debit",
          amount,
          reason: changed
            ? `${data.reason} (calculado: ${computedReason}, US$ ${preview.usdAmount})`
            : `${computedReason} · cobranza legal`,
        }),
        actor.id,
      );
      chargeId = created.id;
      charged += 1;
      await deps.cases.insertPastInterest(
        [
          {
            caseId: record.id,
            campaignId: preview.id,
            chargeId,
            fromMonth: preview.rows[0]!.month,
            toMonth: preview.rows.at(-1)!.month,
            months: preview.rows.length,
            computed: Money.parse(preview.usdAmount),
            charged: amount,
          },
        ],
        actor.id,
      );
    } else {
      waived += 1;
    }
    await deps.decisions.record(
      preview.rows.map((row) => ({
        customerId: record.customerId,
        campaignId: preview.id,
        month: row.month,
        interestDate: row.interestDate,
        base: row.base,
        ratePercent: settings.ratePercent,
        outcome: chargeId ? ("charged" as const) : ("waived" as const),
        chargeId,
      })),
      actor.id,
    );
    await deps.audit.record({
      actorId: actor.id,
      action: chargeId ? "legal.charge_past_interest" : "legal.waive_past_interest",
      entityType: "customer",
      entityId: record.customerId,
      payload: {
        caseId: record.id,
        campaignId: preview.id,
        chargeId,
        months: preview.rows.length,
        computedUsd: preview.usdAmount,
        usdAmount: amount.toDecimalString(),
        ...(changed ? { reason: data.reason } : {}),
      },
    });
  }
  return { charged, waived };
}

/**
 * Capital and interest owed in each campaign of the case when the agreement is signed, oldest
 * campaign first: everything charged up to today, without the payments from the agreement's day
 * on, which go to its installments. A past day still takes in the interest charged since.
 */
function owedAtAgreement(ledger: CustomerLedger, campaigns: readonly LegalCampaign[], agreedOn: string) {
  return campaigns
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((campaign) => {
      const entries = campaignEntries(ledger, campaign.id).filter(
        (entry) => !(entry.kind === "payment" && entry.amount.isNegative() && entry.date >= agreedOn),
      );
      const { capital, interest } = splitDebt(
        entries,
        undefined,
        agreementOn(ledger.windows, ledger.customerId, campaign.id),
      );
      return { campaignId: campaign.id, capital, interest };
    });
}

/** Months whose interest the case's campaigns were already charged, waived, or an earlier agreement covered. */
function alreadyCharged(ledger: CustomerLedger, campaignIds: readonly string[]) {
  const covered = campaignIds.map((id) => monthInAgreement(ledger.windows, ledger.customerId, id));
  return (month: string) =>
    campaignIds.some((id) => ledger.decided.has(`${id}|${month}`)) || covered.some((inside) => inside(month));
}

/**
 * What the agreement form works from: the capital and interest owed in the case's campaigns on the
 * day of the agreement, today unless another day is given, the rate, and the months from that day
 * on that were already charged, which the interest charged ahead leaves out.
 */
export async function agreementStart(
  deps: ReadDeps,
  actor: Actor,
  caseId: unknown,
  agreedOn?: unknown,
): Promise<{
  agreedOn: string;
  capitalUsd: string;
  interestUsd: string;
  ratePercent: string;
  chargedMonths: string[];
}> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const today = deps.today();
  const day = agreedOn === undefined ? today : validateInput(z.iso.date(), agreedOn);
  const ledger = await customerLedger(deps, record.customerId);
  const campaigns = (await deps.lookups.campaigns()).filter((campaign) =>
    record.campaignIds.includes(campaign.id),
  );
  const owed = owedAtAgreement(ledger, campaigns, day);
  const settings = await readInterestSettings(deps.settings);
  const charged = alreadyCharged(ledger, record.campaignIds);
  const chargedMonths: string[] = [];
  const until = nextMonth(today.slice(0, 7));
  for (let month = day.slice(0, 7); month <= until; month = nextMonth(month)) {
    if (charged(month)) chargedMonths.push(month);
  }
  return {
    agreedOn: day,
    capitalUsd: Money.sum(owed.map((item) => item.capital)).toDecimalString(),
    interestUsd: Money.sum(owed.map((item) => positive(item.interest))).toDecimalString(),
    ratePercent: settings.ratePercent,
    chargedMonths,
  };
}

const positive = (amount: Money) => (amount.isPositive() ? amount : Money.zero());

/**
 * Records a payment agreement (D69): the capital owed, the interest agreed and the installments. The
 * interest agreed is the interest owed plus the monthly interest charged ahead up to the month of
 * the last capital installment; another figure needs its reason. The interest owed is brought to the
 * figure agreed with an interest charge or a discount on interest, dated the day of the agreement;
 * from that day payments cover capital first and no monthly interest runs through that month.
 */
export async function recordAgreement(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const data = validateInput(agreementSchema, input);
  const [summary] = await caseSummaries(deps, [record]);
  if (!summary || !isOpenStatus(summary.status))
    throw new DomainError("INVALID_STATE", { reason: "settled" });
  if (summary.status === "agreement") fail("agreedOn", "El caso ya tiene un acuerdo vigente.");
  const today = deps.today();
  if (data.agreedOn > today) fail("agreedOn", "El acuerdo no puede tener una fecha futura.");
  if (data.agreedOn < record.openedOn)
    fail("agreedOn", "El acuerdo no puede ser anterior a la apertura del caso.");

  const ledger = await customerLedger(deps, record.customerId);
  const campaigns = (await deps.lookups.campaigns()).filter((campaign) =>
    record.campaignIds.includes(campaign.id),
  );
  // The agreement settles the interest: the months before it are charged or waived first, in view.
  const settings = await readInterestSettings(deps.settings);
  if (pendingPastInterest(ledger, campaigns, settings, today).length > 0) {
    fail("agreedOn", "Primero cobra o condona el interés de los meses pasados del caso.");
  }
  const owed = owedAtAgreement(ledger, campaigns, data.agreedOn);
  const capital = Money.sum(owed.map((item) => item.capital));
  if (!capital.equals(Money.parse(data.capitalUsd))) {
    fail(
      "capitalUsd",
      `El capital adeudado al ${dmy(data.agreedOn)} es US$ ${capital.toDecimalString()}. Ajusta las cuotas de capital a ese monto.`,
    );
  }
  const interestOwed = Money.sum(owed.map((item) => positive(item.interest)));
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

  const projection = agreementInterestMonths({
    agreedOn: terms.agreedOn,
    capital,
    installments: terms.installments,
    ratePercent: settings.ratePercent,
    skip: alreadyCharged(ledger, record.campaignIds),
  });
  const projected = Money.sum(projection.map((month) => month.amount));
  const computed = interestOwed.add(projected);
  const changed = !terms.interest.equals(computed);
  const interestReason = changed ? (data.interestReason ?? "") : "";
  if (changed && interestReason.length < 5) {
    fail(
      "interestReason",
      `El interés calculado es US$ ${computed.toDecimalString()}. Explica de dónde sale el monto distinto, por ejemplo lo que negoció el abogado.`,
    );
  }
  const chargedAhead = positive(terms.interest.subtract(interestOwed));
  const shares = proportionalShares(
    chargedAhead,
    projection.map((month) => month.amount),
  );
  const months = projection.map((month, index) => ({
    month: month.month,
    base: month.base,
    computed: month.amount,
    charged: shares[index]!,
  }));

  const rate = settings.ratePercent.replace(".", ",");
  const reason = changed
    ? `Acuerdo de pago del ${dmy(terms.agreedOn)}: interés acordado US$ ${terms.interest.toDecimalString()} (calculado US$ ${computed.toDecimalString()}). ${interestReason}`
    : `Interés del acuerdo de pago del ${dmy(terms.agreedOn)}: ${rate} % ${monthRange(projection)}`;
  const adjustmentChargeIds: string[] = [];
  for (const adjustment of interestAdjustments(owed, terms.interest)) {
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
      interestThrough: interestThrough(terms.installments)!,
      interestReason: changed ? interestReason : null,
      months,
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
      interestThrough: interestThrough(terms.installments),
      installments: terms.installments.length,
      ...(changed ? { reason: interestReason } : {}),
    },
  });
  return created;
}

/**
 * Cancels the standing agreement because the customer didn't keep it (D69): what was paid stays as
 * it was, payments go back to covering interest first, and monthly interest runs again from the
 * first whole month after today, on the capital actually owed. The interest charged ahead for those
 * months is taken off with a discount on interest, never more than the interest still owed.
 */
export async function cancelAgreement(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<{ givenBackUsd: string }> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const { reason } = validateInput(cancelAgreementSchema, input);
  const agreement = (await deps.cases.agreements([record.id])).find((item) => item.status === "active");
  if (!agreement) throw new DomainError("INVALID_STATE", { reason: "no_agreement" });
  const today = deps.today();

  const givenBackMonths = monthsGivenBack(
    agreement.months.filter((month) => month.charged.isPositive()),
    today,
  );
  const due = Money.sum(givenBackMonths.map((month) => month.charged));
  let givenBack = Money.zero();
  const givenBackChargeIds: string[] = [];
  if (due.isPositive()) {
    const ledger = await customerLedger(deps, record.customerId);
    const owed = (await deps.lookups.campaigns())
      .filter((campaign) => record.campaignIds.includes(campaign.id))
      .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))
      .map((campaign) => ({
        campaignId: campaign.id,
        interest: campaignSplit(ledger, campaign.id).interest,
      }));
    const owedInterest = Money.sum(owed.map((item) => positive(item.interest)));
    const target = owedInterest.compare(due) > 0 ? owedInterest.subtract(due) : Money.zero();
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
          reason: `Anulación del acuerdo de pago del ${dmy(agreement.agreedOn)}: interés cobrado por adelantado ${monthRange(givenBackMonths)}`,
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

/** Closes a case with nothing left to collect in its campaigns. */
export async function closeLegalCase(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const record = await existingCase(deps, caseId);
  const { reason } = validateInput(closeCaseSchema, input);
  const [summary] = await caseSummaries(deps, [record]);
  if (!summary || record.closedOn) throw new DomainError("INVALID_STATE", { reason: "closed" });
  if (Money.parse(summary.totalUsd).isPositive()) {
    fail("reason", `Las campañas del caso todavía deben US$ ${summary.totalUsd}.`);
  }
  await deps.cases.close(record.id, deps.today(), reason);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.close_case",
    entityType: "customer",
    entityId: record.customerId,
    payload: { caseId: record.id, reason },
  });
}

/**
 * A customer's case as the statement shows it (D69): everyone who sees statements learns that the
 * customer is in legal collection and where the case stands; the figures and installments, only
 * whoever manages legal collection.
 */
export async function statementLegalCase(
  deps: ReadDeps,
  actor: Actor,
  customerId: unknown,
): Promise<{ status: CaseStatus; detail: LegalCaseSummary | null } | null> {
  assertCan(actor, "statements.view");
  const id = validateInput(z.uuid(), customerId);
  const records = await deps.cases.list(id);
  if (records.length === 0) return null;
  const summaries = await caseSummaries(deps, records);
  const shown = summaries.find((summary) => isOpenStatus(summary.status)) ?? summaries.at(-1);
  if (!shown) return null;
  return { status: shown.status, detail: can(actor, "legal.manage") ? shown : null };
}

export type InstallmentAlert = {
  caseId: string;
  customer: { id: string; name: string };
  dueOn: string;
  kind: InstallmentView["kind"];
  pendingUsd: string;
  overdue: boolean;
};

/** Installments overdue, and those due within the next 7 days, of the agreements that stand (D69). */
export async function installmentAlerts(deps: ReadDeps, actor: Actor): Promise<InstallmentAlert[]> {
  assertCan(actor, "legal.manage");
  return dueInstallments(await allLegalCases(deps), deps.today());
}

export function dueInstallments(cases: readonly LegalCaseSummary[], today: string): InstallmentAlert[] {
  const soon = addDays(today, 7);
  return cases
    .flatMap((summary) =>
      summary.agreement?.status === "active" && summary.status === "agreement"
        ? summary.agreement.installments
            .filter((item) => item.status === "overdue" || (item.status !== "paid" && item.dueOn <= soon))
            .map((item) => ({
              caseId: summary.id,
              customer: { id: summary.customer.id, name: summary.customer.name },
              dueOn: item.dueOn,
              kind: item.kind,
              pendingUsd: Money.parse(item.usdAmount).subtract(Money.parse(item.paidUsd)).toDecimalString(),
              overdue: item.status === "overdue",
            }))
        : [],
    )
    .toSorted(
      (a, b) => a.dueOn.localeCompare(b.dueOn) || a.customer.name.localeCompare(b.customer.name, "es"),
    );
}
