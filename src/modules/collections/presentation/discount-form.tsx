"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import type { LedgerKind } from "@/modules/receivables/domain/ledger";
import { Money } from "@/shared/domain/money";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { formatDate, formatMoney } from "@/shared/presentation/format";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { discountSchema, type DiscountInput } from "../application/collection-schemas";
import { discountable, percentBasisPoints, percentOf, type DiscountTarget } from "../domain/discount";
import { splitDebt, type InterestEntry } from "../domain/interest";
import { recordDiscountAction } from "./collection-actions";
import { DISCOUNTS_PATH, NEW_DISCOUNT_PATH, newDiscountPath } from "./collection-routes";

/** A standing ledger entry of the customer, as the browser gets it. */
export type DebtEntryDto = {
  id: string;
  date: string;
  kind: LedgerKind;
  amount: string;
  isInterest: boolean;
};

export type DiscountFormProps = {
  customers: { id: string; code: number; name: string }[];
  /** The chosen customer and their ledger per campaign; null until one is chosen. */
  customer: { id: string; debts: { campaignId: string; label: string; entries: DebtEntryDto[] }[] } | null;
  today: string;
};

const TARGET_TEXT: Record<DiscountTarget, string> = { interest: "interés", capital: "capital" };

/** Capital and interest owed in a campaign at the end of a day, as the use case works them out (D45). */
function owedOn(entries: readonly DebtEntryDto[], date: string) {
  const ledger: InterestEntry[] = entries.map((entry) => ({
    ...entry,
    customerId: "",
    campaignId: "",
    amount: Money.parse(entry.amount),
    reversesEntryId: null,
  }));
  return splitDebt(ledger, date || undefined);
}

/** What the typed discount comes to in dollars; null until it reads as one. */
function discountValue(owed: Money, unit: string, value: string): Money | null {
  if (unit === "percent") return percentBasisPoints(value) === null ? null : percentOf(owed, value);
  if (!/^\d+([.,]\d{1,2})?$/.test(value.trim())) return null;
  return Money.parse(value.trim().replace(",", "."));
}

/** A discount on what a customer owes, on interest or capital, in US$ or as a percent (D49). */
export const DiscountForm = resetOnLeave(function DiscountForm({
  customers,
  customer,
  today,
}: DiscountFormProps) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const debts = useMemo(() => customer?.debts ?? [], [customer]);
  // Start on the first campaign with interest to discount, else the first that owes capital.
  const todays = debts.map((debt) => ({ debt, split: owedOn(debt.entries, today) }));
  const suggested =
    todays.find(({ split }) => split.interest.isPositive()) ??
    todays.find(({ split }) => split.capital.isPositive()) ??
    todays[0];
  const form = useForm({
    resolver: zodResolver(discountSchema),
    defaultValues: {
      customerId: customer?.id ?? "",
      campaignId: suggested?.debt.campaignId ?? "",
      discountDate: today,
      on: suggested && !suggested.split.interest.isPositive() ? "capital" : "interest",
      unit: "usd",
      value: "",
      reason: "",
    } satisfies DiscountInput,
  });
  const { errors } = form.formState;
  const [campaignId, discountDate, on, unit, value] = useWatch({
    control: form.control,
    name: ["campaignId", "discountDate", "on", "unit", "value"],
  });

  const debt = debts.find((row) => row.campaignId === campaignId);
  const split = debt ? owedOn(debt.entries, discountDate) : null;
  const target = (on === "capital" ? "capital" : "interest") satisfies DiscountTarget;
  const owed = split ? discountable(split, target) : Money.zero();
  const amount = split ? discountValue(owed, unit ?? "usd", value) : null;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await recordDiscountAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success(`Descuento de US$ ${formatMoney(result.data.usdAmount)} registrado`);
      router.push(DISCOUNTS_PATH);
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-6">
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
              router.push(event.target.value ? newDiscountPath(event.target.value) : NEW_DISCOUNT_PATH)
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
        {customer && <Owed rows={todays.map(({ debt, split }) => ({ label: debt.label, ...split }))} />}
      </FormSection>

      {customer && debts.length > 0 && (
        <>
          <FormSection title="Descuento">
            <div className="grid gap-5 sm:grid-cols-3">
              <Field data-invalid={!!errors.campaignId}>
                <FieldLabel htmlFor="campaignId">Campaña</FieldLabel>
                <NativeSelect
                  id="campaignId"
                  aria-invalid={!!errors.campaignId}
                  {...form.register("campaignId")}
                >
                  {debts.map((row) => (
                    <NativeSelectOption key={row.campaignId} value={row.campaignId}>
                      {row.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.campaignId]} />
              </Field>
              <Field data-invalid={!!errors.on}>
                <FieldLabel htmlFor="on">Sobre</FieldLabel>
                <NativeSelect id="on" aria-invalid={!!errors.on} {...form.register("on")}>
                  <NativeSelectOption value="interest">El interés</NativeSelectOption>
                  <NativeSelectOption value="capital">El capital</NativeSelectOption>
                </NativeSelect>
                <FieldError errors={[errors.on]} />
              </Field>
              <Field data-invalid={!!errors.discountDate}>
                <FieldLabel htmlFor="discountDate">Fecha</FieldLabel>
                <Controller
                  control={form.control}
                  name="discountDate"
                  render={({ field }) => (
                    <DateInput id="discountDate" invalid={!!errors.discountDate} {...field} />
                  )}
                />
                <FieldError errors={[errors.discountDate]} />
              </Field>
            </div>
            {split && (
              <p className="text-sm text-muted-foreground">
                {discountDate ? `Al ${formatDate(discountDate)}` : "Ese día"} debía{" "}
                <span className="font-medium text-foreground">
                  US$ {formatMoney(owed.toDecimalString())} de {TARGET_TEXT[target]}
                </span>{" "}
                en esta campaña.
              </p>
            )}
            <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1.4fr)]">
              <Field data-invalid={!!errors.value}>
                <FieldLabel htmlFor="value">Descuento</FieldLabel>
                <Input
                  id="value"
                  inputMode="decimal"
                  selectOnFocus
                  aria-invalid={!!errors.value}
                  {...form.register("value")}
                />
                <FieldError errors={[errors.value]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="unit">En</FieldLabel>
                <NativeSelect id="unit" {...form.register("unit")}>
                  <NativeSelectOption value="usd">US$</NativeSelectOption>
                  <NativeSelectOption value="percent">%</NativeSelectOption>
                </NativeSelect>
              </Field>
              <DiscountPreview owed={owed} amount={amount} target={target} percent={unit === "percent"} />
            </div>
            <Field data-invalid={!!errors.reason}>
              <FieldLabel htmlFor="reason">Motivo</FieldLabel>
              <Textarea
                id="reason"
                placeholder="Por ejemplo: paga todo su saldo; acordado con gerencia"
                aria-invalid={!!errors.reason}
                {...form.register("reason")}
              />
              <FieldError errors={[errors.reason]} />
            </Field>
            <FieldDescription>
              Si va junto con un pago, regístralo antes del pago o con una fecha anterior: así el pago cubre
              el monto ya descontado.
            </FieldDescription>
          </FormSection>
          <FieldError errors={[errors.root]} />
          <div className="flex gap-2">
            <Button type="submit" disabled={isSaving}>
              Registrar descuento
            </Button>
            <Link href={DISCOUNTS_PATH} className={buttonVariants({ variant: "ghost" })}>
              Cancelar
            </Link>
          </div>
        </>
      )}
    </form>
  );
});

/** What the customer owes today in each campaign, apart in capital and interest. */
function Owed({ rows }: { rows: { label: string; capital: Money; interest: Money }[] }) {
  const owing = rows.filter((row) => row.capital.isPositive() || row.interest.isPositive());
  if (owing.length === 0) return <p className="text-sm text-muted-foreground">Hoy no tiene deuda.</p>;
  return (
    <dl className="flex flex-wrap gap-3 text-sm">
      {owing.map((row) => (
        <div key={row.label} className="rounded-lg border border-warning/40 bg-warning/8 px-3 py-2">
          <dt className="text-xs text-muted-foreground">Debe hoy en {row.label}</dt>
          <dd className="font-semibold tabular-nums">
            US$ {formatMoney(row.capital.toDecimalString())} de capital
            {row.interest.isPositive() && ` · US$ ${formatMoney(row.interest.toDecimalString())} de interés`}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** "= US$ 150,00 · queda debiendo US$ 150,00 de interés", while typing. */
function DiscountPreview({
  owed,
  amount,
  target,
  percent,
}: {
  owed: Money;
  amount: Money | null;
  target: DiscountTarget;
  percent: boolean;
}) {
  if (!amount || !amount.isPositive()) return <span aria-hidden />;
  const exceeds = amount.compare(owed) > 0;
  return (
    <p className="text-sm sm:mt-8" aria-live="polite">
      {percent && <span className="font-medium">= US$ {formatMoney(amount.toDecimalString())} · </span>}
      {exceeds ? (
        <span className="text-destructive">Pasa de lo que debía de {TARGET_TEXT[target]}.</span>
      ) : (
        <span className="text-muted-foreground">
          Queda debiendo US$ {formatMoney(owed.subtract(amount).toDecimalString())} de {TARGET_TEXT[target]}.
        </span>
      )}
    </p>
  );
}
