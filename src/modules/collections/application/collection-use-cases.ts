import { z } from "zod";
import type { LedgerRepository } from "@/modules/receivables/application/ledger-ports";
import { postToLedger, reverseInLedger } from "@/modules/receivables/application/ledger-service";
import { posting } from "@/modules/receivables/domain/ledger";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import type { DocumentCounter } from "@/shared/application/document-counter";
import { type Paged, pageWindow, paged } from "@/shared/application/pagination";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { normalizeForComparison, optionalText } from "@/shared/domain/text";
import {
  allocate,
  allocateInOrder,
  type Allocation,
  type AllocationTarget,
  type CampaignBalance,
} from "../domain/allocation";
import { discountable, discountConcept, percentOf, percentReason } from "../domain/discount";
import { agreementOn, splitDebt, standingEntries, type InterestEntry } from "../domain/interest";
import {
  CHARGE_CONCEPTS,
  DISCOUNT_CONCEPTS,
  chargeLedgerAmount,
  chargeRecord,
  isDiscount,
  paymentRecord,
} from "../domain/payment";
import type {
  ChargeRepository,
  ChargeView,
  CollectionLookups,
  CurrentRate,
  DailyRateRepository,
  LegalDebt,
  LegalPayments,
  OpeningBalanceRepository,
  OfficialRate,
  OfficialRateSource,
  PaymentListItem,
  PaymentRepository,
  PaymentView,
} from "./collection-ports";
import {
  chargeSchema,
  dailyRateSchema,
  discountSchema,
  nextReceiptNumberSchema,
  paymentSchema,
  chargeSearchSchema,
  paymentSearchSchema,
  voidReasonSchema,
} from "./collection-schemas";
import { stopFollowingOfficialRate } from "./official-rate";
import { cancelPayment, savePayment } from "./payment-service";
import type { SettingsStore } from "@/shared/application/settings-store";

export type CollectionDeps = {
  payments: PaymentRepository;
  charges: ChargeRepository;
  rates: DailyRateRepository;
  /** Whether the rate in force follows the official one (D42). */
  settings: SettingsStore;
  openingBalances: OpeningBalanceRepository;
  receipts: DocumentCounter;
  ledger: LedgerRepository;
  lookups: CollectionLookups;
  legal: LegalPayments;
  audit: AuditTrail;
  /** Today's business date in Bolivia; voids are dated the day they happen. */
  today: () => string;
};

/**
 * Records a payment, applies it and credits the customer's debt (domain model, M6). What goes to a
 * campaign in legal collection first charges the interest that ran up to its day (D74).
 */
export async function recordPayment(
  deps: Omit<CollectionDeps, "charges" | "rates" | "today">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string; receiptNumber: number }> {
  assertCan(actor, "payments.manage");
  const data = validateInput(paymentSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const fail = (field: string, message: string) => (fieldErrors[field] = [message]);

  const customer = await deps.lookups.customer(data.customerId);
  if (!customer?.isActive) fail("customerId", "Elige un cliente activo.");
  const dateCampaign = await deps.lookups.campaignOn(data.paymentDate);
  if (!dateCampaign) fail("paymentDate", "La fecha no cae en ninguna campaña.");
  else if (dateCampaign.status === "closed") fail("paymentDate", "La campaña de esa fecha ya está cerrada.");

  const legal = await deps.legal.debtOf(data.customerId);
  const isLegal = (campaignId: string) => Boolean(legal?.campaignIds.includes(campaignId));
  if (data.target === "legal") {
    if (!legal) fail("target", "El cliente no tiene un caso de cobranza legal abierto.");
    else if (data.paymentDate < legal.openedOn)
      fail("paymentDate", `El caso de cobranza legal se abrió después, el ${dmy(legal.openedOn)}.`);
  }
  let target: AllocationTarget = { kind: "oldest_debt" };
  if (data.target === "campaign" && data.campaignId) {
    if (!(await deps.lookups.campaignStatus(data.campaignId))) fail("campaignId", "Elige una campaña.");
    target = { kind: "campaign", campaignId: data.campaignId };
  }
  if (data.target === "note" && data.noteId) {
    const note = await deps.lookups.confirmedNote(data.noteId);
    if (note?.customerId !== data.customerId) fail("noteId", "Elige una boleta confirmada de este cliente.");
    else target = { kind: "note", noteId: data.noteId, campaignId: note.campaignId };
  }
  if (Object.keys(fieldErrors).length > 0 || !dateCampaign) {
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });
  }

  const payment = paymentRecord({
    paymentDate: data.paymentDate,
    customerId: data.customerId,
    amount: Money.parse(data.amount, data.currency),
    exchangeRate: ExchangeRate.parse(data.exchangeRate),
    method: data.method,
    inKindDescription: optionalText(data.inKindDescription) ?? null,
    reference: optionalText(data.reference) ?? null,
    observations: optionalText(data.observations) ?? null,
    concept: optionalText(data.concept) ?? null,
    settlesNoteId: null,
  });
  let allocations: Allocation[];
  if (target.kind === "oldest_debt") {
    // Debt in legal collection has its own rate and order, so it is only paid by name.
    const others = (await deps.lookups.balances(data.customerId)).filter(
      (balance) => !isLegal(balance.campaignId),
    );
    if (data.target === "legal" && legal) {
      await deps.legal.chargeInterest(data.customerId, data.paymentDate, legal.campaignIds, actor.id);
      const debts = await legalOrder(deps.lookups, data.customerId, data.paymentDate, isLegal);
      allocations = allocateInOrder(payment.usdAmount, debts, dateCampaign.id);
    } else if (legal && !others.some((balance) => balance.balance.isPositive())) {
      throw new DomainError("VALIDATION_FAILED", {
        fieldErrors: { target: ["Lo que debe está en cobranza legal: elige esa opción."] },
      });
    } else {
      allocations = allocate(payment.usdAmount, target, others, dateCampaign.id);
    }
  } else {
    if (legal && isLegal(target.campaignId) && data.paymentDate >= legal.openedOn) {
      await deps.legal.chargeInterest(data.customerId, data.paymentDate, [target.campaignId], actor.id);
    }
    allocations = allocate(payment.usdAmount, target, [], dateCampaign.id);
  }
  const printedNumber = data.paperReceiptNumber ? Number(data.paperReceiptNumber) : undefined;
  const saved = await savePayment(deps, payment, allocations, actor.id, printedNumber);
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.record_payment",
    entityType: "payment",
    entityId: saved.id,
    payload: {
      number: saved.receiptNumber,
      paperNumber: printedNumber !== undefined,
      customerId: data.customerId,
      usdAmount: payment.usdAmount.toDecimalString(),
    },
  });
  return saved;
}

/** What the customer owes in legal collection, for the payment form (D74); null without an open case. */
export async function customerLegalDebt(
  deps: Pick<CollectionDeps, "legal">,
  actor: Actor,
  customerId: unknown,
): Promise<LegalDebt | null> {
  assertCan(actor, "payments.manage");
  return deps.legal.debtOf(validateInput(z.uuid(), customerId));
}

const dmy = (isoDate: string) => isoDate.split("-").toReversed().join("/");

/**
 * The order a payment fills a customer's debt in legal collection in (D74): campaign by campaign,
 * oldest first, each covering interest before capital (D45); under a payment agreement, the capital of
 * all of them first and then their interest.
 */
async function legalOrder(
  lookups: CollectionLookups,
  customerId: string,
  paymentDate: string,
  isLegal: (campaignId: string) => boolean,
): Promise<{ campaignId: string; balance: Money }[]> {
  const debts = (await lookups.balances(customerId))
    .filter((balance) => isLegal(balance.campaignId))
    .toSorted((a, b) => a.startsOn.localeCompare(b.startsOn));
  const windows = await lookups.agreementWindows(customerId);
  if (!debts.some((debt) => agreementOn(windows, customerId, debt.campaignId)(paymentDate))) return debts;
  const entries = standingEntries(await lookups.debtEntries(customerId));
  const splits = debts.map((debt) => ({
    campaignId: debt.campaignId,
    ...splitDebt(
      entries.filter((entry) => entry.campaignId === debt.campaignId),
      undefined,
      agreementOn(windows, customerId, debt.campaignId),
    ),
  }));
  return [
    ...splits.map((split) => ({ campaignId: split.campaignId, balance: split.capital })),
    ...splits.map((split) => ({ campaignId: split.campaignId, balance: split.interest })),
  ];
}

/** The number the next receipt the system issues will get. */
export async function nextReceiptNumber(
  deps: Pick<CollectionDeps, "payments" | "receipts">,
  actor: Actor,
): Promise<number> {
  assertCan(actor, "payments.manage");
  return deps.receipts.peek((candidate) => deps.payments.receiptNumberInUse(candidate));
}

/**
 * Where the system's receipt numbers continue: a range the paper pads won't reach, so a paper receipt
 * typed in later never collides with one the system issued (D28).
 */
export async function setNextReceiptNumber(
  deps: Pick<CollectionDeps, "payments" | "receipts" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<void> {
  assertCan(actor, "payments.manage");
  const nextNumber = Number(validateInput(nextReceiptNumberSchema, input).nextNumber);
  if (await deps.payments.receiptNumberInUse(nextNumber)) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { nextNumber: ["Ese número ya lo tiene otro recibo."] },
    });
  }
  await deps.receipts.set(nextNumber);
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.set_next_receipt_number",
    entityType: "document_counter",
    entityId: "receipt",
    payload: { number: nextNumber },
  });
}

export async function voidPayment(
  deps: Pick<CollectionDeps, "payments" | "ledger" | "audit" | "today">,
  actor: Actor,
  paymentId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "payments.manage");
  const id = validateInput(z.uuid(), paymentId);
  const { reason } = validateInput(voidReasonSchema, input);
  const payment = await deps.payments.findById(id);
  if (!payment) throw new DomainError("NOT_FOUND", { entity: "payment", id });
  if (payment.status !== "recorded") throw new DomainError("INVALID_STATE", { status: payment.status });
  if (payment.settlesNote) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: {
        reason: [
          `Este pago llegó con la boleta al contado N.º ${payment.settlesNote.number}; anula la boleta.`,
        ],
      },
    });
  }
  await cancelPayment(deps, id, reason, deps.today(), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.void_payment",
    entityType: "payment",
    entityId: id,
    payload: { number: payment.receiptNumber, reason },
  });
}

export async function getPayment(
  deps: Pick<CollectionDeps, "payments">,
  actor: Actor,
  paymentId: unknown,
): Promise<PaymentView> {
  assertCan(actor, "payments.manage");
  const id = validateInput(z.uuid(), paymentId);
  const payment = await deps.payments.findById(id);
  if (!payment) throw new DomainError("NOT_FOUND", { entity: "payment", id });
  return payment;
}

export async function listPayments(
  deps: Pick<CollectionDeps, "payments">,
  actor: Actor,
  input: unknown,
): Promise<Paged<PaymentListItem>> {
  assertCan(actor, "payments.manage");
  const { text, status, customerId, page, pages } = validateInput(paymentSearchSchema, input);
  const result = await deps.payments.list({
    text: normalizeForComparison(text),
    status,
    customerId: customerId || undefined,
    ...pageWindow({ page, pages }),
  });
  return paged({ page, pages }, result);
}

/** An extra debit, for example interest, in the chosen campaign. */
export async function recordCharge(
  deps: Pick<CollectionDeps, "charges" | "ledger" | "lookups" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "payments.manage");
  const data = validateInput(chargeSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  if (!(await deps.lookups.customer(data.customerId))?.isActive) {
    fieldErrors.customerId = ["Elige un cliente activo."];
  }
  const status = await deps.lookups.campaignStatus(data.campaignId);
  if (!status) fieldErrors.campaignId = ["Elige una campaña."];
  else if (
    status === "closed" &&
    !(data.concept === "legal_fees" && (await deps.lookups.inOpenLegalCase(data.customerId, data.campaignId)))
  ) {
    // Legal fees still reach a closed campaign in an open legal case (D74).
    fieldErrors.campaignId = ["Esa campaña ya está cerrada."];
  }
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  const charge = chargeRecord({
    chargeDate: data.chargeDate,
    customerId: data.customerId,
    campaignId: data.campaignId,
    concept: data.concept,
    direction: data.direction,
    amount: Money.parse(data.amount),
    reason: data.reason,
  });
  const created = await deps.charges.insert(charge, actor.id);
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
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.record_charge",
    entityType: "customer",
    entityId: charge.customerId,
    payload: {
      chargeId: created.id,
      concept: charge.concept,
      usdAmount: chargeLedgerAmount(charge).toDecimalString(),
      reason: charge.reason,
    },
  });
  return created;
}

export async function voidCharge(
  deps: Pick<CollectionDeps, "charges" | "ledger" | "audit" | "today">,
  actor: Actor,
  chargeId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "payments.manage");
  const id = validateInput(z.uuid(), chargeId);
  const { reason } = validateInput(voidReasonSchema, input);
  const charge = await deps.charges.findById(id);
  if (!charge) throw new DomainError("NOT_FOUND", { entity: "charge", id });
  if (charge.status !== "recorded") throw new DomainError("INVALID_STATE", { status: charge.status });
  await deps.charges.markVoided(id, reason, actor.id);
  await reverseInLedger(deps.ledger, { type: "charge", id }, deps.today(), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: isDiscount(charge.concept) ? "collections.void_discount" : "collections.void_charge",
    entityType: "customer",
    entityId: charge.customer.id,
    payload: { chargeId: id, reason },
  });
}

export async function listCharges(
  deps: Pick<CollectionDeps, "charges">,
  actor: Actor,
  input: unknown,
): Promise<Paged<ChargeView>> {
  assertCan(actor, "payments.manage");
  const { text, status, page, pages } = validateInput(chargeSearchSchema, input);
  const result = await deps.charges.list({
    text: normalizeForComparison(text),
    status,
    concepts: CHARGE_CONCEPTS,
    ...pageWindow({ page, pages }),
  });
  return paged({ page, pages }, result);
}

/**
 * A discount on what a customer owes in one campaign (D49): on interest or on capital, in US$ or as a
 * percent of what is owed on its day, and never more than that. It lowers the debt as a charge that
 * only credits, so it is voided like one. A closed campaign takes it too: its debt is still collected.
 */
export async function recordDiscount(
  deps: Pick<CollectionDeps, "charges" | "ledger" | "lookups" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string; usdAmount: string }> {
  assertCan(actor, "payments.manage");
  const data = validateInput(discountSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  if (!(await deps.lookups.customer(data.customerId))) fieldErrors.customerId = ["Elige un cliente."];
  if (!(await deps.lookups.campaignStatus(data.campaignId))) fieldErrors.campaignId = ["Elige una campaña."];
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  const entries = await deps.lookups.debtEntries(data.customerId, data.campaignId);
  const windows = await deps.lookups.agreementWindows(data.customerId);
  const owed = discountable(
    splitDebt(
      standingEntries(entries),
      data.discountDate,
      agreementOn(windows, data.customerId, data.campaignId),
    ),
    data.on,
  );
  const what = data.on === "interest" ? "interés" : "capital";
  if (!owed.isPositive()) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { on: [`Ese día no debía ${what} en esta campaña.`] },
    });
  }
  const amount =
    data.unit === "percent" ? percentOf(owed, data.value) : Money.parse(data.value.replace(",", "."));
  if (!amount.isPositive()) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { value: ["El descuento debe ser mayor que 0."] },
    });
  }
  if (amount.compare(owed) > 0) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: {
        value: [`No puede pasar de lo que debía ese día: US$ ${owed.toDecimalString()} de ${what}.`],
      },
    });
  }

  const charge = chargeRecord({
    chargeDate: data.discountDate,
    customerId: data.customerId,
    campaignId: data.campaignId,
    concept: discountConcept(data.on),
    direction: "credit",
    amount,
    reason: data.unit === "percent" ? `${percentReason(data.value, owed)} · ${data.reason}` : data.reason,
  });
  const created = await deps.charges.insert(charge, actor.id);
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
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.record_discount",
    entityType: "customer",
    entityId: charge.customerId,
    payload: {
      chargeId: created.id,
      concept: charge.concept,
      usdAmount: amount.toDecimalString(),
      reason: charge.reason,
    },
  });
  return { id: created.id, usdAmount: amount.toDecimalString() };
}

export async function listDiscounts(
  deps: Pick<CollectionDeps, "charges">,
  actor: Actor,
  input: unknown,
): Promise<Paged<ChargeView>> {
  assertCan(actor, "payments.manage");
  const { text, status, page, pages } = validateInput(chargeSearchSchema, input);
  const result = await deps.charges.list({
    text: normalizeForComparison(text),
    status,
    concepts: DISCOUNT_CONCEPTS,
    ...pageWindow({ page, pages }),
  });
  return paged({ page, pages }, result);
}

/** A customer's standing ledger in each campaign they have moved in, for the discount form to work from. */
export async function customerDebtEntries(
  deps: Pick<CollectionDeps, "lookups">,
  actor: Actor,
  customerId: unknown,
): Promise<{ campaignId: string; entries: InterestEntry[] }[]> {
  assertCan(actor, "payments.manage");
  const entries = standingEntries(await deps.lookups.debtEntries(validateInput(z.uuid(), customerId)));
  return [...Map.groupBy(entries, (entry) => entry.campaignId)].map(([campaignId, own]) => ({
    campaignId,
    entries: own,
  }));
}

/** Records a day's rate; it stays in force for customers without their own until another replaces it (D36). */
export async function setDailyRate(
  deps: Pick<CollectionDeps, "rates" | "audit" | "settings">,
  actor: Actor,
  input: unknown,
): Promise<{ stoppedFollowing: boolean }> {
  assertCan(actor, "payments.manage");
  const data = validateInput(dailyRateSchema, input);
  const rate = ExchangeRate.parse(data.rate);
  await deps.rates.save(data.rateDate, rate, actor.id);
  // A typed rate is administration's own: following the official one stops; "Usar oficial" doesn't (D42).
  const stoppedFollowing =
    data.source === "typed" && (await stopFollowingOfficialRate(deps.settings, actor.id));
  await deps.audit.record({
    actorId: actor.id,
    action: "collections.set_daily_rate",
    entityType: "daily_exchange_rate",
    entityId: data.rateDate,
    payload: { name: `${data.rateDate}: ${rate.toDecimalString()}`, source: data.source, stoppedFollowing },
  });
  return { stoppedFollowing };
}

/** The last rate administration recorded; whoever writes notes or payments may read it (D36). */
export async function currentRate(
  deps: Pick<CollectionDeps, "rates">,
  actor: Actor,
  isoDate: unknown,
): Promise<CurrentRate | null> {
  if (!can(actor, "notes.manage")) assertCan(actor, "payments.manage");
  return (await deps.rates.currentOn(validateInput(z.iso.date(), isoDate))) ?? null;
}

/** The central bank's rate, as a reference for whoever records the rate; never applied by itself (D36). */
export async function officialRate(
  deps: { official: OfficialRateSource },
  actor: Actor,
): Promise<OfficialRate | null> {
  assertCan(actor, "payments.manage");
  return deps.official.latest();
}

/** What the customer owes per campaign, to decide where a payment goes. */
export async function customerBalances(
  deps: Pick<CollectionDeps, "lookups">,
  actor: Actor,
  customerId: unknown,
): Promise<CampaignBalance[]> {
  assertCan(actor, "payments.manage");
  return deps.lookups.balances(validateInput(z.uuid(), customerId));
}
