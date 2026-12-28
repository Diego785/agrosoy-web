import { z } from "zod";
import { saveOpeningBalance } from "@/modules/collections/application/opening-balances";
import { readInterestSettings } from "@/modules/collections/application/late-interest";
import { addDays } from "@/modules/collections/domain/interest";
import type { Actor } from "@/shared/application/actor";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import {
  defaultExchangeRate,
  OLD_DEBT_RATE,
  OLD_DEBT_UNTIL,
  type DefaultRates,
} from "../domain/daily-interest";
import { isOpenStatus } from "../domain/legal-case";
import { caseFile, openCaseFile, voidableInterest } from "./legal-interest";
import {
  agreementView,
  campaignSplit,
  caseFiles,
  chargedThrough,
  collectedPayments,
  collectedView,
  customerLedger,
  dueOnOf,
  fail,
  interestStartOf,
  label,
  openCaseOf,
  summarize,
  type CaseFile,
  type CustomerLedger,
  type LegalDeps,
  type ReadDeps,
} from "./legal-ledger";
import type {
  CampaignLabel,
  CaseCampaignRecord,
  CollectedView,
  InstallmentView,
  LegalCampaign,
  LegalCaseDetail,
  LegalCaseSummary,
  LegalCustomer,
  OwedCampaignView,
} from "./legal-ports";
import {
  addAccountsSchema,
  caseListSchema,
  closeCaseSchema,
  openCaseSchema,
  removeCaseSchema,
  updateCaseSchema,
  type AddAccountsInput,
} from "./legal-schemas";

export type { LegalDeps } from "./legal-ledger";

/** Overdue installments first, then by customer. */
const byUrgency = (a: LegalCaseSummary, b: LegalCaseSummary) =>
  b.overdueInstallments - a.overdueInstallments || a.customer.name.localeCompare(b.customer.name, "es");

/** Every case, for report 16 (D74). */
export async function allLegalCases(deps: ReadDeps): Promise<LegalCaseSummary[]> {
  const today = deps.today();
  return (await caseFiles(deps, await deps.cases.list()))
    .map((file) => summarize(file, today))
    .toSorted(byUrgency);
}

export async function listLegalCases(
  deps: ReadDeps,
  actor: Actor,
  input: unknown,
): Promise<{ status: z.infer<typeof caseListSchema>["status"]; cases: LegalCaseSummary[] }> {
  assertCan(actor, "legal.view");
  const { status } = validateInput(caseListSchema, input);
  return {
    status,
    cases: (await allLegalCases(deps)).filter((summary) =>
      status === "all" ? true : status === "open" ? isOpenStatus(summary.status) : summary.status === status,
    ),
  };
}

export async function getLegalCase(deps: ReadDeps, actor: Actor, caseId: unknown): Promise<LegalCaseDetail> {
  assertCan(actor, "legal.view");
  const file = await caseFile(deps, caseId);
  const today = deps.today();
  const receipts = await deps.lookups.receipts(file.record.customerId);
  const voidable = voidableInterest(file);
  const labelOf = (campaignId: string) => label(file.campaignById.get(campaignId)!);
  return {
    ...summarize(file, today),
    closeReason: file.record.closeReason,
    interestCharges: file.interest.map((row) => ({
      id: row.id,
      campaign: labelOf(row.campaignId),
      isVoided: row.isVoided,
      from: row.from,
      through: row.through,
      days: row.days,
      computedUsd: row.computed.toDecimalString(),
      chargedUsd: row.charged.toDecimalString(),
      canVoid: voidable.has(row.id),
    })),
    payments: collectedPayments(file)
      .toSorted((a, b) => a.date.localeCompare(b.date))
      .map((payment) => ({
        ...collectedView([payment]),
        paymentId: receipts.get(payment.entryId)?.paymentId ?? null,
        receiptNumber: receipts.get(payment.entryId)?.receiptNumber ?? null,
        date: payment.date,
        campaign: labelOf(payment.campaignId),
      })),
    earlierAgreements: file.agreements
      .slice(0, -1)
      .map((agreement) => agreementView(file, agreement, today))
      .toReversed(),
    canRemove: canRemove(file),
  };
}

/** A case nothing was charged or agreed in can still be withdrawn, as if it had never been opened. */
const canRemove = (file: CaseFile) =>
  !file.record.closedOn && file.agreements.length === 0 && file.interest.every((row) => row.isVoided);

/** The customers a case can be opened for, inactive ones too. */
export async function caseCustomerOptions(
  deps: Pick<LegalDeps, "lookups">,
  actor: Actor,
): Promise<{ id: string; code: number; name: string; isActive: boolean }[]> {
  assertCan(actor, "legal.register");
  return deps.lookups.customerOptions();
}

export type AccountOptions = {
  customer: LegalCustomer;
  /** The campaigns the customer owes in; those already in the case are marked. */
  campaigns: OwedCampaignView[];
  /**
   * Campaigns a debt that isn't in the system can go to, each with where its interest would start: the
   * overdue ones first, newest first.
   */
  otherCampaigns: (CampaignLabel & { dueOn: string; interestFrom: string })[];
  openCaseId: string | null;
  ratePercent: string;
  exchangeRates: DefaultRates;
};

/** What a customer can bring into legal collection, and the terms a new case starts with. */
export async function accountOptions(
  deps: ReadDeps & Pick<LegalDeps, "settings">,
  actor: Actor,
  customerId: unknown,
): Promise<AccountOptions> {
  assertCan(actor, "legal.register");
  const id = validateInput(z.uuid(), customerId);
  const [customer] = await deps.lookups.customers([id]);
  if (!customer) throw new DomainError("NOT_FOUND", { entity: "customer", id });
  const ledger = await customerLedger(deps, id);
  const openCase = await openCaseOf(deps, id);
  const inCase = new Set(openCase?.record.campaigns.map((campaign) => campaign.campaignId));
  const today = deps.today();
  const campaigns = (await deps.lookups.campaigns()).toSorted((a, b) => a.startsOn.localeCompare(b.startsOn));
  const owed = campaigns.flatMap((campaign): OwedCampaignView[] => {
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
        interestFrom: interestStartOf(ledger, campaign),
        inCase: inCase.has(campaign.id),
      },
    ];
  });
  const taken = new Set([...owed.map((campaign) => campaign.id), ...inCase]);
  const settings = await readInterestSettings(deps.settings);
  return {
    customer,
    campaigns: owed,
    otherCampaigns: campaigns
      .filter((campaign) => !taken.has(campaign.id))
      .toReversed()
      .toSorted((a, b) => Number(a.dueOn >= today) - Number(b.dueOn >= today))
      .map((campaign) => ({
        ...label(campaign),
        dueOn: campaign.dueOn,
        interestFrom: interestStartOf(ledger, campaign),
      })),
    openCaseId: openCase?.record.id ?? null,
    ratePercent: settings.ratePercent,
    exchangeRates: {
      oldDebts: OLD_DEBT_RATE,
      oldDebtsUntil: OLD_DEBT_UNTIL,
      inForce: await deps.lookups.rateInForce(id, today),
    },
  };
}

type Accounts = { campaigns: AddAccountsInput["campaigns"]; newDebts: AddAccountsInput["newDebts"] };

/**
 * The campaigns that enter a case. A debt that wasn't in the system is typed with its capital and
 * becomes an opening balance (D29), so one step registers an account the lawyer takes on.
 */
async function registerAccounts(
  deps: LegalDeps,
  actor: Actor,
  customerId: string,
  openedOn: string,
  accounts: Accounts,
  ledger: CustomerLedger,
): Promise<CaseCampaignRecord[]> {
  const known = new Map((await deps.lookups.campaigns()).map((campaign) => [campaign.id, campaign]));
  const openCase = await openCaseOf(deps, customerId);
  const taken = new Set(openCase?.record.campaigns.map((campaign) => campaign.campaignId));
  const owes = (campaignId: string) => {
    const { capital, interest } = campaignSplit(ledger, campaignId);
    return capital.add(interest).isPositive();
  };
  const seen = new Set<string>();
  const check = (campaignId: string, field: string) => {
    if (!known.has(campaignId)) fail(field, "Elige campañas de la lista.");
    if (taken.has(campaignId)) fail(field, "Una de esas campañas ya está en cobranza legal.");
    if (seen.has(campaignId)) fail(field, "Esa campaña está repetida.");
    seen.add(campaignId);
  };
  for (const account of accounts.campaigns) {
    check(account.campaignId, "campaigns");
    if (!owes(account.campaignId)) fail("campaigns", "El cliente no debe nada en una de esas campañas.");
  }
  for (const [index, debt] of accounts.newDebts.entries()) {
    check(debt.campaignId, `newDebts.${index}.campaignId`);
    if (owes(debt.campaignId)) {
      fail(`newDebts.${index}.campaignId`, "El cliente ya debe en esa campaña: márcala en la lista.");
    }
    if (!Money.parse(debt.capitalUsd).isPositive()) {
      fail(`newDebts.${index}.capitalUsd`, "Escribe un monto mayor que 0.");
    }
    if (await deps.openingBalances.hasRecorded(customerId, debt.campaignId)) {
      fail(`newDebts.${index}.campaignId`, "Ya tiene un saldo inicial en esa campaña.");
    }
    await saveOpeningBalance(
      deps,
      {
        balanceDate: debt.interestFrom < openedOn ? debt.interestFrom : openedOn,
        customerId,
        campaignId: debt.campaignId,
        amount: Money.parse(debt.capitalUsd),
        note: "Cobranza legal",
      },
      actor.id,
    );
  }
  return [...accounts.campaigns, ...accounts.newDebts].map((account) => ({
    campaignId: account.campaignId,
    interestFrom: account.interestFrom,
    interestUntil: null,
  }));
}

/**
 * Opens a case with a customer's overdue debts (D74), already in the system or typed here; a customer
 * has one open case at a time. Whoever registers without managing interest gets the default terms.
 */
export async function openLegalCase(deps: LegalDeps, actor: Actor, input: unknown): Promise<{ id: string }> {
  assertCan(actor, "legal.register");
  const data = validateInput(openCaseSchema, input);
  const [customer] = await deps.lookups.customers([data.customerId]);
  if (!customer) fail("customerId", "Elige el cliente.");
  if (data.openedOn > deps.today()) fail("openedOn", "El caso no puede abrirse en una fecha futura.");
  if (await openCaseOf(deps, data.customerId)) {
    fail("customerId", "El cliente ya tiene un caso abierto. Agrega la cuenta a ese caso.");
  }
  const ledger = await customerLedger(deps, data.customerId);
  const campaigns = await registerAccounts(deps, actor, data.customerId, data.openedOn, data, ledger);
  const terms = can(actor, "legal.manage")
    ? { ratePercent: data.ratePercent, exchangeRate: data.exchangeRate }
    : await defaultTerms(deps, actor, data.customerId, campaigns);

  const details = {
    stage: data.stage,
    fileNumber: data.fileNumber,
    filedOn: data.filedOn,
    lawyer: data.lawyer,
    notes: data.notes,
  };
  const created = await deps.cases.insert(
    {
      customerId: data.customerId,
      openedOn: data.openedOn,
      ...details,
      ratePercent: terms.ratePercent,
      exchangeRate: ExchangeRate.parse(terms.exchangeRate),
      campaigns,
    },
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.open_case",
    entityType: "customer",
    entityId: data.customerId,
    payload: { caseId: created.id, campaigns, ...terms, fileNumber: data.fileNumber, name: customer!.name },
  });
  return created;
}

async function defaultTerms(
  deps: LegalDeps,
  actor: Actor,
  customerId: string,
  campaigns: readonly CaseCampaignRecord[],
) {
  const options = await accountOptions(deps, actor, customerId);
  const dueOf = new Map((await deps.lookups.campaigns()).map((campaign) => [campaign.id, campaign.dueOn]));
  return {
    ratePercent: options.ratePercent,
    exchangeRate: defaultExchangeRate(
      campaigns.flatMap((campaign) => dueOf.get(campaign.campaignId) ?? []),
      options.exchangeRates,
    ),
  };
}

/** Adds debts to an open case; with an agreement in force it takes none, since they would be left out of it. */
export async function addAccounts(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.register");
  const { file, summary } = await openCaseFile(deps, caseId);
  const data = validateInput(addAccountsSchema, input);
  if (summary.status === "agreement") {
    fail("campaigns", "Con un acuerdo vigente no se agregan cuentas. Anula el acuerdo primero.");
  }
  const { customerId, openedOn } = file.record;
  const campaigns = await registerAccounts(deps, actor, customerId, openedOn, data, file.ledger);
  await deps.cases.addCampaigns(file.record.id, campaigns);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.add_accounts",
    entityType: "customer",
    entityId: customerId,
    payload: { caseId: file.record.id, campaigns },
  });
}

/** Takes a campaign out of a case while no interest of it became a figure and another one stays. */
export async function removeCampaign(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  campaignId: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const { file } = await openCaseFile(deps, caseId);
  const campaign = file.campaigns.find((own) => own.id === validateInput(z.uuid(), campaignId));
  if (!campaign) throw new DomainError("NOT_FOUND", { entity: "campaign", id: String(campaignId) });
  if (file.campaigns.length === 1) throw new DomainError("INVALID_STATE", { reason: "last_campaign" });
  if (chargedThrough(file, campaign) !== campaign.interestFrom) {
    throw new DomainError("INVALID_STATE", { reason: "interest_charged" });
  }
  await deps.cases.removeCampaign(file.record.id, campaign.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.remove_campaign",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: { caseId: file.record.id, campaignId: campaign.id },
  });
}

/** The case's file details; its rate and exchange rate too for whoever manages interest. */
export async function updateLegalCase(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.register");
  const { file } = await openCaseFile(deps, caseId);
  const { ratePercent, exchangeRate, ...details } = validateInput(updateCaseSchema, input);
  const terms = can(actor, "legal.manage") ? { ratePercent, exchangeRate } : {};
  const next = {
    ...details,
    ratePercent: terms.ratePercent ?? file.record.ratePercent,
    exchangeRate: terms.exchangeRate ? ExchangeRate.parse(terms.exchangeRate) : file.record.exchangeRate,
  };
  await deps.cases.update(file.record.id, next);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.update_case",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: {
      caseId: file.record.id,
      ...details,
      ratePercent: next.ratePercent,
      exchangeRate: next.exchangeRate.toDecimalString(),
    },
  });
}

/** Closes a case with nothing left to collect in its campaigns. */
export async function closeLegalCase(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const file = await caseFile(deps, caseId);
  const { reason } = validateInput(closeCaseSchema, input);
  if (file.record.closedOn) throw new DomainError("INVALID_STATE", { reason: "closed" });
  const { totalUsd } = summarize(file, deps.today());
  if (Money.parse(totalUsd).isPositive()) {
    fail("reason", `Las campañas del caso todavía deben US$ ${totalUsd}.`);
  }
  await deps.cases.close(file.record.id, deps.today(), reason);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.close_case",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: { caseId: file.record.id, reason },
  });
}

/**
 * Withdraws a case opened by mistake: the debt goes back to the technician and to late interest by
 * the month. Only while nothing was charged or agreed in it; debts typed with it stay as balances.
 */
export async function removeLegalCase(
  deps: LegalDeps,
  actor: Actor,
  caseId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "legal.manage");
  const file = await caseFile(deps, caseId);
  const { reason } = validateInput(removeCaseSchema, input);
  if (!canRemove(file)) throw new DomainError("INVALID_STATE", { reason: "interest_charged" });
  await deps.files.remove("legal_memorial", file.record.id);
  await deps.cases.remove(file.record.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "legal.remove_case",
    entityType: "customer",
    entityId: file.record.customerId,
    payload: { caseId: file.record.id, reason },
  });
}

/** A customer's case for their statement, only for whoever sees legal collection (D74). */
export async function statementLegalCase(
  deps: ReadDeps,
  actor: Actor,
  customerId: unknown,
): Promise<LegalCaseSummary | null> {
  assertCan(actor, "statements.view");
  if (!can(actor, "legal.view")) return null;
  const files = await caseFiles(deps, await deps.cases.list(validateInput(z.uuid(), customerId)));
  const summaries = files.map((file) => summarize(file, deps.today()));
  return summaries.find((summary) => isOpenStatus(summary.status)) ?? summaries.at(-1) ?? null;
}

export type CollectedRow = CollectedView & {
  caseId: string;
  customer: LegalCaseSummary["customer"];
  campaign: CampaignLabel & { startsOn: string };
  payments: number;
};

/** What legal collection brought in between two days, per customer and campaign: capital and interest apart. */
export async function collectedInLegal(
  deps: ReadDeps,
  days: { from?: string; to?: string },
): Promise<CollectedRow[]> {
  const today = deps.today();
  return (await caseFiles(deps, await deps.cases.list())).flatMap((file) => {
    const { id, customer } = summarize(file, today);
    const payments = Map.groupBy(collectedPayments(file, days), (payment) => payment.campaignId);
    return file.campaigns.flatMap((campaign: LegalCampaign) => {
      const own = payments.get(campaign.id);
      if (!own) return [];
      return [
        {
          ...collectedView(own),
          caseId: id,
          customer,
          campaign: { ...label(campaign), startsOn: campaign.startsOn },
          payments: own.length,
        },
      ];
    });
  });
}

export type InstallmentAlert = {
  caseId: string;
  customer: { id: string; name: string };
  dueOn: string;
  kind: InstallmentView["kind"];
  pendingUsd: string;
  overdue: boolean;
};

/** Installments overdue, and those due within the next 7 days, of the agreements that stand (D74). */
export async function installmentAlerts(deps: ReadDeps, actor: Actor): Promise<InstallmentAlert[]> {
  assertCan(actor, "legal.view");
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
