"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { applyActionError } from "@/shared/presentation/form-errors";
import { formatDate, formatMoney, formatRate, trimDecimalZeros } from "@/shared/presentation/format";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import type { LegalDebt } from "../application/collection-ports";
import { paymentSchema, type PaymentInput } from "../application/collection-schemas";
import { PAYMENT_METHODS } from "../domain/payment";
import { recordPaymentAction } from "./collection-actions";
import { CURRENCY_LABELS, METHOD_LABELS } from "./collection-labels";
import { NEW_PAYMENT_PATH, PAYMENTS_PATH, newPaymentPath, paymentPath } from "./collection-routes";
import { DateInput } from "@/shared/presentation/date-input";
import { FormSection } from "@/shared/presentation/form-section";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";

export type PaymentFormProps = {
  customers: { id: string; code: number; name: string }[];
  /** The chosen customer, with what they owe; null until one is chosen. */
  customer: {
    id: string;
    fixedExchangeRate: string | null;
    /** What they owe outside legal collection. */
    balances: { campaignId: string; label: string; balance: string }[];
    /** What they owe in legal collection, its interest up to today (D74). */
    legal: LegalDebt | null;
    notes: { id: string; number: number | null; noteDate: string; total: string }[];
  } | null;
  campaigns: { id: string; label: string }[];
  today: string;
  /** The last rate administration recorded, if any (D36). */
  currentRate: string | null;
  /** The number the receipt gets unless it is a paper one (D28). */
  nextReceiptNumber: number;
  /** Whether it comes from the customer's legal case. */
  payLegal: boolean;
};

export const PaymentForm = resetOnLeave(function PaymentForm({
  customers,
  customer,
  campaigns,
  today,
  currentRate,
  nextReceiptNumber,
  payLegal,
}: PaymentFormProps) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [isPaper, setIsPaper] = useState(false);
  const suggestedRate = customer?.fixedExchangeRate ?? currentRate;
  const legal = customer?.legal && Number(customer.legal.totalUsd) > 0 ? customer.legal : null;
  const owesElsewhere = customer?.balances.some((row) => Number(row.balance) > 0) ?? false;
  const startsLegal = !!legal && (payLegal || !owesElsewhere);
  const rateOf = (target: string) => {
    const rate = target === "legal" && legal ? legal.exchangeRate : suggestedRate;
    return rate ? trimDecimalZeros(rate) : "";
  };
  const form = useForm({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      customerId: customer?.id ?? "",
      paymentDate: today,
      amount: "",
      exchangeRate: rateOf(startsLegal ? "legal" : "oldest_debt"),
      currency: "USD",
      method: "transfer",
      inKindDescription: "",
      reference: "",
      target: startsLegal ? "legal" : "oldest_debt",
      campaignId: "",
      noteId: "",
      observations: "",
      concept: "",
      paperReceiptNumber: "",
    } satisfies PaymentInput as PaymentInput,
  });
  const { errors } = form.formState;
  const [currency, amount, exchangeRate, method, target] = useWatch({
    control: form.control,
    name: ["currency", "amount", "exchangeRate", "method", "target"],
  });

  /** Each debt has its rate; one typed by hand stays. */
  const targetField = form.register("target", {
    onChange: (event: { target: { value: string } }) => {
      const next = event.target.value;
      const known = [rateOf("legal"), rateOf("oldest_debt")];
      if (known.includes(form.getValues("exchangeRate"))) form.setValue("exchangeRate", rateOf(next));
    },
  });

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await recordPaymentAction({
        ...values,
        paperReceiptNumber: isPaper ? values.paperReceiptNumber : "",
      });
      if (!result.ok) {
        return applyActionError(form, result.error, {
          paperReceiptNumber: "Ya hay un recibo con ese número.",
        });
      }
      toast.success(`Recibo N.º ${result.data.receiptNumber} registrado`);
      router.push(paymentPath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-6">
      <FormSection title="Cliente">
        <Field data-invalid={!!errors.customerId}>
          <FieldLabel htmlFor="customerId" className="sr-only">
            Cliente
          </FieldLabel>
          <NativeSelect
            id="customerId"
            value={customer?.id ?? ""}
            aria-invalid={!!errors.customerId}
            onChange={(event) =>
              router.push(event.target.value ? newPaymentPath(event.target.value) : NEW_PAYMENT_PATH)
            }
          >
            <NativeSelectOption value="">Elegir cliente…</NativeSelectOption>
            {customers.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {formatCustomerCode(option.code)} · {option.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.customerId]} />
        </Field>

        {customer && (owesElsewhere || !legal) && <Balances balances={customer.balances} />}
        {legal && <LegalBalance legal={legal} />}
      </FormSection>

      {customer && (
        <>
          <FormSection title="Pago">
            <div className="grid gap-5 sm:grid-cols-3">
              <Field data-invalid={!!errors.paymentDate}>
                <FieldLabel htmlFor="paymentDate">Fecha</FieldLabel>
                <Controller
                  control={form.control}
                  name="paymentDate"
                  render={({ field }) => (
                    <DateInput id="paymentDate" invalid={!!errors.paymentDate} {...field} />
                  )}
                />
                <FieldError errors={[errors.paymentDate]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="currency">Moneda</FieldLabel>
                <NativeSelect id="currency" {...form.register("currency")}>
                  <NativeSelectOption value="USD">{CURRENCY_LABELS.USD}</NativeSelectOption>
                  <NativeSelectOption value="BOB">{CURRENCY_LABELS.BOB}</NativeSelectOption>
                </NativeSelect>
              </Field>
              <Field data-invalid={!!errors.amount}>
                <FieldLabel htmlFor="amount">Monto ({currency === "USD" ? "US$" : "Bs"})</FieldLabel>
                <Input
                  id="amount"
                  inputMode="decimal"
                  selectOnFocus
                  aria-invalid={!!errors.amount}
                  {...form.register("amount")}
                />
                <FieldError errors={[errors.amount]} />
              </Field>
              <Field data-invalid={!!errors.exchangeRate}>
                <FieldLabel htmlFor="exchangeRate">Tipo de cambio (Bs por US$)</FieldLabel>
                <Input
                  id="exchangeRate"
                  inputMode="decimal"
                  selectOnFocus
                  aria-invalid={!!errors.exchangeRate}
                  {...form.register("exchangeRate")}
                />
                <FieldDescription>
                  {target === "legal"
                    ? "Tipo de cambio del caso legal."
                    : customer.fixedExchangeRate
                      ? "Tipo de cambio fijo del cliente."
                      : currentRate
                        ? "Tipo de cambio vigente."
                        : "Todavía no se registró un tipo de cambio."}
                </FieldDescription>
                <FieldError errors={[errors.exchangeRate]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="method">Forma de pago</FieldLabel>
                <NativeSelect id="method" {...form.register("method")}>
                  {PAYMENT_METHODS.map((option) => (
                    <NativeSelectOption key={option} value={option}>
                      {METHOD_LABELS[option]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field data-invalid={!!errors.reference}>
                <FieldLabel htmlFor="reference">Referencia (opcional)</FieldLabel>
                <Input
                  id="reference"
                  placeholder="N.º de transferencia o depósito"
                  {...form.register("reference")}
                />
                <FieldError errors={[errors.reference]} />
              </Field>
            </div>
            {method === "in_kind" && (
              <Field data-invalid={!!errors.inKindDescription}>
                <FieldLabel htmlFor="inKindDescription">Qué entregó y valor acordado</FieldLabel>
                <Input
                  id="inKindDescription"
                  placeholder="Por ejemplo: 10 t de soya a US$ 300 la tonelada"
                  aria-invalid={!!errors.inKindDescription}
                  {...form.register("inKindDescription")}
                />
                <FieldError errors={[errors.inKindDescription]} />
              </Field>
            )}
            <dl className="flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1 border-t pt-4 text-sm">
              <dt className="text-muted-foreground">
                Baja la deuda en{currency === "BOB" && " (Bs ÷ tipo de cambio)"}
              </dt>
              <dd className="text-xl font-semibold tracking-tight tabular-nums">
                US$ {formatMoney(usdValue(currency, amount, exchangeRate) ?? "0")}
              </dd>
            </dl>
          </FormSection>

          <FormSection title="Aplicar a">
            {legal && (
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" value="legal" className="mt-0.5 size-4 accent-primary" {...targetField} />
                <span>
                  Cobranza legal
                  <span className="block text-xs text-muted-foreground">
                    {legal.hasAgreement
                      ? "Con el acuerdo vigente, cubre primero el capital y después el interés."
                      : "Cubre primero el interés hasta la fecha del pago y después el capital."}
                  </span>
                </span>
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" value="oldest_debt" className="size-4 accent-primary" {...targetField} />
              La deuda más antigua primero{legal && ", sin la de cobranza legal"}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" value="campaign" className="size-4 accent-primary" {...targetField} />
              Una campaña
            </label>
            {target === "campaign" && (
              <Field data-invalid={!!errors.campaignId} className="ml-6 max-w-sm">
                <NativeSelect
                  aria-label="Campaña"
                  aria-invalid={!!errors.campaignId}
                  {...form.register("campaignId")}
                >
                  <NativeSelectOption value="">Elegir campaña…</NativeSelectOption>
                  {campaigns.map((campaign) => (
                    <NativeSelectOption key={campaign.id} value={campaign.id}>
                      {campaign.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.campaignId]} />
              </Field>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                value="note"
                className="size-4 accent-primary"
                disabled={customer.notes.length === 0}
                {...targetField}
              />
              Una boleta
              {customer.notes.length === 0 && (
                <span className="text-muted-foreground">(no tiene boletas confirmadas)</span>
              )}
            </label>
            <FieldError errors={[errors.target]} />
            {target === "note" && (
              <Field data-invalid={!!errors.noteId} className="ml-6 max-w-sm">
                <NativeSelect aria-label="Boleta" aria-invalid={!!errors.noteId} {...form.register("noteId")}>
                  <NativeSelectOption value="">Elegir boleta…</NativeSelectOption>
                  {customer.notes.map((note) => (
                    <NativeSelectOption key={note.id} value={note.id}>
                      N.º {note.number} · {formatDate(note.noteDate)} · US$ {formatMoney(note.total)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.noteId]} />
              </Field>
            )}
          </FormSection>

          <FormSection title="Para el recibo">
            <Field data-invalid={!!errors.concept}>
              <FieldLabel htmlFor="concept">Por concepto de (opcional)</FieldLabel>
              <Input id="concept" aria-invalid={!!errors.concept} {...form.register("concept")} />
              <FieldDescription>Si lo dejas vacío, dirá a qué se aplicó el pago.</FieldDescription>
              <FieldError errors={[errors.concept]} />
            </Field>
            <Field data-invalid={!!errors.observations}>
              <FieldLabel htmlFor="observations">Observaciones (opcional)</FieldLabel>
              <Textarea id="observations" {...form.register("observations")} />
              <FieldError errors={[errors.observations]} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isPaper}
                onChange={(event) => {
                  setIsPaper(event.target.checked);
                  // A hidden number must not hold the form back.
                  if (!event.target.checked) form.setValue("paperReceiptNumber", "");
                }}
                className="size-4 accent-primary"
              />
              Es un recibo de papel con número impreso
            </label>
            {isPaper ? (
              <Field data-invalid={!!errors.paperReceiptNumber}>
                <FieldLabel htmlFor="paperReceiptNumber">Número impreso</FieldLabel>
                <Input
                  id="paperReceiptNumber"
                  inputMode="numeric"
                  selectOnFocus
                  className="max-w-40"
                  aria-invalid={!!errors.paperReceiptNumber}
                  {...form.register("paperReceiptNumber")}
                />
                <FieldError errors={[errors.paperReceiptNumber]} />
              </Field>
            ) : (
              <p className="text-sm">
                Recibirá el <strong>N.º {nextReceiptNumber}</strong>.
              </p>
            )}
          </FormSection>

          <FieldError errors={[errors.root]} />
          <div className="flex gap-2">
            <Button type="submit" disabled={isSaving}>
              Registrar pago
            </Button>
            <Link href={PAYMENTS_PATH} className={buttonVariants({ variant: "ghost" })}>
              Cancelar
            </Link>
          </div>
        </>
      )}
    </form>
  );
});

/** What the customer owes in legal collection today, in dollars and bolivianos (D74). */
function LegalBalance({ legal }: { legal: LegalDebt }) {
  const figures = [
    ["Capital", `US$ ${formatMoney(legal.capitalUsd)}`],
    [legal.hasAgreement ? "Interés del acuerdo" : "Interés a hoy", `US$ ${formatMoney(legal.interestUsd)}`],
    [legal.hasAgreement ? "Debe" : "Debe hoy", `US$ ${formatMoney(legal.totalUsd)}`],
    [`En bolivianos a ${formatRate(legal.exchangeRate)}`, `Bs ${formatMoney(legal.totalBob)}`],
  ] as const;
  return (
    <div className="rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-sm">
      <span className="font-medium">En cobranza legal</span>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Balances({ balances }: { balances: NonNullable<PaymentFormProps["customer"]>["balances"] }) {
  const owing = balances.filter((row) => Number(row.balance) !== 0);
  if (owing.length === 0) return <p className="text-sm text-muted-foreground">No tiene deuda registrada.</p>;
  return (
    <dl className="flex flex-wrap gap-3 text-sm">
      {owing.map((row) => (
        <div key={row.campaignId} className="rounded-lg border border-warning/40 bg-warning/8 px-3 py-2">
          <dt className="text-xs text-muted-foreground">Debe en {row.label}</dt>
          <dd className="font-semibold tabular-nums">US$ {formatMoney(row.balance)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The payment's value in dollars while typing; null until amount and rate are readable. */
function usdValue(currency: string, amount: string, rate: string): string | null {
  try {
    const money = Money.parse(amount.replace(",", "."), currency === "BOB" ? "BOB" : "USD");
    if (money.currency === "USD") return money.toDecimalString();
    return ExchangeRate.parse(rate.replace(",", ".")).toUsd(money).toDecimalString();
  } catch {
    return null;
  }
}
