"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { formatDate, formatMoney, formatRate, formatUsd } from "@/shared/presentation/format";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { cn } from "@/shared/presentation/utils";
import type { AgreementStart } from "../application/legal-agreements";
import { agreementSchema, type AgreementInput } from "../application/legal-schemas";
import { rateText, totalInterest } from "../domain/daily-interest";
import {
  addMonths,
  agreementInterest,
  monthlyInstallments,
  type Installment,
  type InstallmentKind,
} from "../domain/legal-case";
import { InterestPeriods } from "./interest-periods";
import { agreementStartAction, recordAgreementAction } from "./legal-actions";
import { INSTALLMENT_KIND_LABELS } from "./legal-labels";
import { typedMoney } from "./typed-money";

type InstallmentRow = AgreementInput["installments"][number];

/** Monthly installments of one kind, from the generator's inputs. */
function generated(
  total: string,
  count: string,
  firstDueOn: string,
  kind: InstallmentKind,
): InstallmentRow[] {
  const amount = typedMoney(total);
  const times = Number(count);
  if (
    !amount ||
    !Number.isInteger(times) ||
    times < 1 ||
    times > 60 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(firstDueOn)
  ) {
    return [];
  }
  return monthlyInstallments({ total: amount, count: times, firstDueOn, kind }).map((installment) => ({
    dueOn: installment.dueOn,
    kind: installment.kind,
    usdAmount: installment.amount.toDecimalString(),
  }));
}

/** The interest the agreement charges ahead with the capital installments typed so far. */
function projectionOf(start: AgreementStart, rows: readonly InstallmentRow[]) {
  const installments = rows.flatMap((row): Installment[] => {
    const amount = typedMoney(row.usdAmount);
    return amount?.isPositive() && /^\d{4}-\d{2}-\d{2}$/.test(row.dueOn)
      ? [{ dueOn: row.dueOn, kind: row.kind, amount }]
      : [];
  });
  const periods = agreementInterest({
    agreedOn: start.agreedOn,
    campaigns: start.campaigns.map((campaign) => ({
      campaignId: campaign.id,
      capital: Money.parse(campaign.capitalUsd),
      interestFrom: campaign.interestFrom,
      interestUntil: campaign.interestUntil,
    })),
    installments,
    ratePercent: start.ratePercent,
  });
  const projected = totalInterest(periods);
  return { periods, projected, computed: Money.parse(start.interestUsd).add(projected) };
}

/**
 * The payment agreement (D74): the capital owed, the interest agreed and the installments of each.
 * The interest agreed is the interest owed plus the rate charged ahead, by the day, up to the last
 * capital installment; another figure needs its reason. From its day payments cover capital
 * first.
 */
export const AgreementForm = resetOnLeave(function AgreementForm({
  caseId,
  start,
}: {
  caseId: string;
  start: AgreementStart;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [isLoading, startLoading] = useTransition();
  const [owed, setOwed] = useState(start);
  const [interestEdited, setInterestEdited] = useState(false);
  const firstMonth = addMonths(start.agreedOn, 1);
  const [plan, setPlan] = useState({
    capitalCount: "1",
    capitalFrom: firstMonth,
    interestCount: "1",
    interestFrom: addMonths(start.agreedOn, 2),
  });
  const form = useForm({
    resolver: zodResolver(agreementSchema),
    defaultValues: (() => {
      const capitalRows = generated(start.capitalUsd, "1", firstMonth, "capital");
      const { computed } = projectionOf(start, capitalRows);
      return {
        agreedOn: start.agreedOn,
        capitalUsd: start.capitalUsd,
        interestUsd: computed.toDecimalString(),
        interestReason: "",
        installments: [
          ...capitalRows,
          ...generated(computed.toDecimalString(), "1", addMonths(start.agreedOn, 2), "interest"),
        ],
        notes: "",
      } satisfies AgreementInput;
    })(),
  });
  const { errors } = form.formState;
  const installments = useFieldArray({ control: form.control, name: "installments" });
  const rows = useWatch({ control: form.control, name: "installments" }) ?? [];
  const interestTyped = useWatch({ control: form.control, name: "interestUsd" });

  const projection = projectionOf(owed, rows);
  const interestAgreed = interestEdited ? (typedMoney(interestTyped) ?? Money.zero()) : projection.computed;
  const interestDiffers = interestEdited && !interestAgreed.equals(projection.computed);

  const sumOf = (kind: InstallmentKind) =>
    Money.sum(
      rows.filter((row) => row.kind === kind).map((row) => typedMoney(row.usdAmount) ?? Money.zero()),
    );
  const capitalSum = sumOf("capital");
  const interestSum = sumOf("interest");

  function changeDate(agreedOn: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(agreedOn) || agreedOn === owed.agreedOn) return;
    startLoading(async () => {
      const result = await agreementStartAction(caseId, agreedOn);
      if (!result.ok) return;
      form.setValue("capitalUsd", result.data.capitalUsd);
      setOwed(result.data);
    });
  }

  function useComputed() {
    setInterestEdited(false);
    form.setValue("interestUsd", projection.computed.toDecimalString());
    form.setValue("interestReason", "");
  }

  function fillInstallments() {
    const capitalRows = generated(owed.capitalUsd, plan.capitalCount, plan.capitalFrom, "capital");
    const interest = interestEdited ? interestAgreed : projectionOf(owed, capitalRows).computed;
    installments.replace([
      ...capitalRows,
      ...generated(interest.toDecimalString(), plan.interestCount, plan.interestFrom, "interest"),
    ]);
  }

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await recordAgreementAction(caseId, {
        ...values,
        interestUsd: interestAgreed.toDecimalString(),
        interestReason: interestDiffers ? values.interestReason : undefined,
      });
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Acuerdo registrado");
      router.refresh();
    }),
  );

  const campaignOf = new Map(owed.campaigns.map((campaign) => [campaign.id, campaign]));
  const total = (label: string, sum: Money, target: Money) => (
    <span className={cn("tabular-nums", !sum.equals(target) && "font-medium text-destructive")}>
      {label}: {formatUsd(sum.toDecimalString())} de {formatUsd(target.toDecimalString())}
    </span>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Field data-invalid={!!errors.agreedOn}>
          <FieldLabel htmlFor="agreedOn">Fecha del acuerdo</FieldLabel>
          <Controller
            control={form.control}
            name="agreedOn"
            render={({ field }) => (
              <DateInput
                id="agreedOn"
                invalid={!!errors.agreedOn}
                {...field}
                onChange={(value) => {
                  field.onChange(value);
                  changeDate(value);
                }}
              />
            )}
          />
          <FieldError errors={[errors.agreedOn]} />
        </Field>
        <Field data-invalid={!!errors.capitalUsd}>
          <FieldLabel>Capital adeudado</FieldLabel>
          <span className={cn("py-1.5 text-lg font-semibold tabular-nums", isLoading && "opacity-50")}>
            {formatUsd(owed.capitalUsd)}
          </span>
          <FieldDescription>Sin los pagos desde ese día, que van a las cuotas.</FieldDescription>
          <FieldError errors={[errors.capitalUsd]} />
        </Field>
        <Field data-invalid={!!errors.interestUsd}>
          <FieldLabel htmlFor="interestUsd">Interés acordado (US$)</FieldLabel>
          <Controller
            control={form.control}
            name="interestUsd"
            render={({ field }) => (
              <Input
                id="interestUsd"
                inputMode="decimal"
                selectOnFocus
                aria-invalid={!!errors.interestUsd}
                {...field}
                value={interestEdited ? field.value : projection.computed.toDecimalString()}
                onChange={(event) => {
                  setInterestEdited(true);
                  field.onChange(event.target.value);
                }}
              />
            )}
          />
          <FieldDescription>
            {interestDiffers ? (
              <>
                Calculado: {formatUsd(projection.computed.toDecimalString())}.{" "}
                <button type="button" className="underline underline-offset-2" onClick={useComputed}>
                  Usar el calculado
                </button>
              </>
            ) : (
              "A la fecha más el del acuerdo."
            )}
          </FieldDescription>
          <FieldError errors={[errors.interestUsd]} />
        </Field>
      </div>

      <div
        className={cn("flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm", isLoading && "opacity-50")}
      >
        <div className="flex justify-between gap-3">
          <span>Interés a la fecha</span>
          <span className="tabular-nums">{formatUsd(owed.interestUsd)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span>
            Interés del acuerdo
            {projection.periods.length > 0 &&
              `: ${rateText(owed.ratePercent)} % mensual, por día, hasta el ${formatDate(projection.periods.at(-1)!.to)}`}
          </span>
          <span className="tabular-nums">{formatUsd(projection.projected.toDecimalString())}</span>
        </div>
        <InterestPeriods
          periods={projection.periods.map((period) => ({
            from: period.from,
            to: period.to,
            days: period.days,
            baseUsd: period.base.toDecimalString(),
            usdAmount: period.amount.toDecimalString(),
            campaign: campaignOf.get(period.campaignId),
          }))}
        />
        <div className="flex justify-between gap-3 border-t pt-1 font-medium">
          <span>Interés calculado</span>
          <span className="tabular-nums">{formatUsd(projection.computed.toDecimalString())}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span>
            Total del acuerdo en bolivianos{" "}
            <span className="text-muted-foreground">a {formatRate(owed.exchangeRate)}</span>
          </span>
          <span className="tabular-nums">
            Bs{" "}
            {formatMoney(
              ExchangeRate.parse(owed.exchangeRate)
                .toBob(Money.parse(owed.capitalUsd).add(interestAgreed))
                .toDecimalString(),
            )}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Corre hasta la última cuota de capital, sobre el capital que las cuotas dejan pendiente. Pagar antes
          no lo baja.
        </p>
      </div>

      {interestDiffers && (
        <Field data-invalid={!!errors.interestReason}>
          <FieldLabel htmlFor="interestReason">Motivo del interés distinto</FieldLabel>
          <Textarea
            id="interestReason"
            placeholder="Por ejemplo: el abogado negoció US$ 200 de interés total"
            aria-invalid={!!errors.interestReason}
            {...form.register("interestReason")}
          />
          <FieldError errors={[errors.interestReason]} />
        </Field>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-dashed p-3">
        <span className="text-sm font-medium">Armar las cuotas</span>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["capital", "capitalCount", "capitalFrom"],
              ["interest", "interestCount", "interestFrom"],
            ] as const
          ).map(([kind, countKey, fromKey]) => (
            <div key={kind} className="flex flex-wrap items-end gap-2">
              <Field className="w-24">
                <FieldLabel htmlFor={`${kind}-count`}>{INSTALLMENT_KIND_LABELS[kind]}</FieldLabel>
                <Input
                  id={`${kind}-count`}
                  inputMode="numeric"
                  selectOnFocus
                  value={plan[countKey]}
                  onChange={(event) => setPlan({ ...plan, [countKey]: event.target.value })}
                />
              </Field>
              <label htmlFor={`${kind}-from`} className="pb-2 text-sm text-muted-foreground">
                cuotas mensuales desde
              </label>
              <div className="w-36">
                <DateInput
                  id={`${kind}-from`}
                  value={plan[fromKey]}
                  onChange={(value) => setPlan({ ...plan, [fromKey]: value })}
                />
              </div>
            </div>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={fillInstallments}>
          <WandSparklesIcon aria-hidden /> Armar cuotas
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {installments.fields.map((field, index) => {
          const lineErrors = errors.installments?.[index];
          return (
            <div
              key={field.id}
              className="flex flex-wrap items-start gap-2 rounded-lg border bg-muted/30 p-2.5"
            >
              <span className="w-6 self-center text-right text-xs text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              <div className="w-36">
                <label htmlFor={`installment-${index}`} className="sr-only">
                  Vence el
                </label>
                <Controller
                  control={form.control}
                  name={`installments.${index}.dueOn`}
                  render={({ field: dateField }) => (
                    <DateInput id={`installment-${index}`} invalid={!!lineErrors?.dueOn} {...dateField} />
                  )}
                />
              </div>
              <NativeSelect
                className="w-32"
                aria-label="Tipo"
                {...form.register(`installments.${index}.kind`)}
              >
                <NativeSelectOption value="capital">Capital</NativeSelectOption>
                <NativeSelectOption value="interest">Interés</NativeSelectOption>
              </NativeSelect>
              <Input
                className="w-32 text-right"
                inputMode="decimal"
                selectOnFocus
                placeholder="US$"
                aria-label="Monto"
                aria-invalid={!!lineErrors?.usdAmount}
                {...form.register(`installments.${index}.usdAmount`)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-label="Quitar cuota"
                onClick={() => installments.remove(index)}
              >
                <Trash2Icon aria-hidden />
              </Button>
              <FieldError className="w-full" errors={[lineErrors?.dueOn ?? lineErrors?.usdAmount]} />
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              installments.append({
                dueOn: addMonths(rows.at(-1)?.dueOn ?? owed.agreedOn, 1),
                kind: "capital",
                usdAmount: "",
              })
            }
          >
            <PlusIcon aria-hidden /> Otra cuota
          </Button>
          <div className="flex flex-col items-end gap-0.5 text-sm">
            {total("Capital en cuotas", capitalSum, Money.parse(owed.capitalUsd))}
            {total("Interés en cuotas", interestSum, interestAgreed)}
          </div>
        </div>
        <FieldError errors={[errors.installments?.root ?? errors.installments]} />
      </div>

      <Field data-invalid={!!errors.notes}>
        <FieldLabel htmlFor="agreement-notes">Notas (opcional)</FieldLabel>
        <Textarea
          id="agreement-notes"
          placeholder="Por ejemplo: firmado ante el juzgado, con garantía del vehículo"
          aria-invalid={!!errors.notes}
          {...form.register("notes")}
        />
        <FieldError errors={[errors.notes]} />
      </Field>
      <FieldError errors={[errors.root]} />
      <Button type="submit" className="self-start" disabled={isSaving || isLoading}>
        Registrar acuerdo
      </Button>
    </form>
  );
});
