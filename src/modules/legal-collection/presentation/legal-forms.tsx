"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { monthName } from "@/modules/collections/domain/interest";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { Money } from "@/shared/domain/money";
import type { ActionResult } from "@/shared/presentation/action-result";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { formatDate, formatUsd } from "@/shared/presentation/format";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/presentation/ui/alert-dialog";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { cn } from "@/shared/presentation/utils";
import type { CampaignLabel, OwedCampaignView, PastInterestPreview } from "../application/legal-ports";
import {
  agreementSchema,
  openCaseSchema,
  pastInterestSchema,
  updateCaseSchema,
  type AgreementInput,
  type OpenCaseInput,
  type PastInterestInput,
  type UpdateCaseInput,
} from "../application/legal-schemas";
import {
  addMonths,
  agreementInterestMonths,
  monthlyInstallments,
  monthRange,
  type Installment,
  type InstallmentKind,
} from "../domain/legal-case";
import {
  agreementStartAction,
  cancelAgreementAction,
  chargePastInterestAction,
  closeLegalCaseAction,
  openLegalCaseAction,
  recordAgreementAction,
  updateLegalCaseAction,
} from "./legal-actions";
import { INSTALLMENT_KIND_LABELS } from "./legal-labels";
import { LEGAL_CASES_PATH, NEW_LEGAL_CASE_PATH, legalCasePath, newLegalCasePath } from "./legal-routes";

/** A typed amount as Money, or null while it isn't one yet. */
function typedMoney(value: string | undefined): Money | null {
  try {
    return Money.parse((value ?? "").trim().replace(",", "."));
  } catch {
    return null;
  }
}

type CampaignOption = CampaignLabel & { dueOn: string; totalUsd: string; disabled?: boolean };

/** Checkboxes for a case's campaigns, each with its due date and what the customer owes in it. */
function CampaignChecklist({
  options,
  value,
  onChange,
  invalid,
}: {
  options: CampaignOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  invalid?: boolean;
}) {
  return (
    <div
      className={cn("flex flex-col gap-2 rounded-lg", invalid && "ring-1 ring-destructive/40")}
      role="group"
    >
      {options.map((option) => (
        <label
          key={option.id}
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm",
            option.disabled ? "opacity-60" : "cursor-pointer hover:bg-muted/60",
          )}
        >
          <input
            type="checkbox"
            className="size-4 accent-primary"
            disabled={option.disabled}
            checked={value.includes(option.id)}
            onChange={(event) =>
              onChange(event.target.checked ? [...value, option.id] : value.filter((id) => id !== option.id))
            }
          />
          <span className="font-medium">{campaignLabel(option)}</span>
          <span className="text-xs text-muted-foreground">vence {formatDate(option.dueOn)}</span>
          <span className="ml-auto font-medium tabular-nums">{formatUsd(option.totalUsd)}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Opens a case for a customer the legal department takes on (D69): the customer first, which loads
 * the campaigns they owe in, then the campaigns and the file's details.
 */
export const OpenCaseForm = resetOnLeave(function OpenCaseForm({
  customers,
  customerId,
  campaigns,
  openCaseId,
  today,
}: {
  customers: { id: string; code: number; name: string }[];
  customerId: string;
  campaigns: OwedCampaignView[];
  openCaseId: string | null;
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(openCaseSchema),
    defaultValues: {
      customerId,
      openedOn: today,
      campaignIds: campaigns
        .filter((campaign) => campaign.isOverdue && !campaign.inCase)
        .map((campaign) => campaign.id),
      fileNumber: "",
      filedOn: "",
      lawyer: "",
      notes: "",
    } satisfies OpenCaseInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await openLegalCaseAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Caso abierto");
      router.push(legalCasePath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-6">
      <FormSection title="Cliente">
        <Field data-invalid={!!errors.customerId}>
          <FieldLabel htmlFor="customerId">Cliente</FieldLabel>
          <NativeSelect
            id="customerId"
            value={customerId}
            aria-invalid={!!errors.customerId}
            onChange={(event) =>
              router.replace(event.target.value ? newLegalCasePath(event.target.value) : NEW_LEGAL_CASE_PATH)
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
      </FormSection>

      {customerId && openCaseId && (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm">
          Este cliente ya tiene un caso abierto.{" "}
          <Link
            href={legalCasePath(openCaseId)}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Ver el caso
          </Link>{" "}
          para agregarle campañas.
        </p>
      )}
      {customerId && !openCaseId && campaigns.length === 0 && (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm">
          Este cliente no debe nada en ninguna campaña.
        </p>
      )}

      {customerId && !openCaseId && campaigns.length > 0 && (
        <>
          <FormSection title="Campañas del caso">
            <Controller
              control={form.control}
              name="campaignIds"
              render={({ field }) => (
                <CampaignChecklist
                  options={campaigns.map((campaign) => ({ ...campaign, disabled: campaign.inCase }))}
                  value={field.value}
                  onChange={field.onChange}
                  invalid={!!errors.campaignIds}
                />
              )}
            />
            <FieldDescription>Vienen marcadas las campañas ya vencidas.</FieldDescription>
            <FieldError errors={[errors.campaignIds]} />
          </FormSection>

          <FormSection title="Expediente">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={!!errors.openedOn}>
                <FieldLabel htmlFor="openedOn">Pasa a legal el</FieldLabel>
                <Controller
                  control={form.control}
                  name="openedOn"
                  render={({ field }) => <DateInput id="openedOn" invalid={!!errors.openedOn} {...field} />}
                />
                <FieldError errors={[errors.openedOn]} />
              </Field>
              <Field data-invalid={!!errors.fileNumber}>
                <FieldLabel htmlFor="fileNumber">N.º de expediente (opcional)</FieldLabel>
                <Input id="fileNumber" aria-invalid={!!errors.fileNumber} {...form.register("fileNumber")} />
                <FieldError errors={[errors.fileNumber]} />
              </Field>
              <Field data-invalid={!!errors.filedOn}>
                <FieldLabel htmlFor="filedOn">Memorial presentado el (opcional)</FieldLabel>
                <Controller
                  control={form.control}
                  name="filedOn"
                  render={({ field }) => (
                    <DateInput id="filedOn" invalid={!!errors.filedOn} {...field} value={field.value ?? ""} />
                  )}
                />
                <FieldError errors={[errors.filedOn]} />
              </Field>
              <Field data-invalid={!!errors.lawyer}>
                <FieldLabel htmlFor="lawyer">Abogado (opcional)</FieldLabel>
                <Input id="lawyer" aria-invalid={!!errors.lawyer} {...form.register("lawyer")} />
                <FieldError errors={[errors.lawyer]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.notes}>
              <FieldLabel htmlFor="notes">Notas (opcional)</FieldLabel>
              <Textarea id="notes" aria-invalid={!!errors.notes} {...form.register("notes")} />
              <FieldError errors={[errors.notes]} />
            </Field>
          </FormSection>
        </>
      )}

      <FieldError errors={[errors.root]} />
      <div className="flex gap-2">
        {customerId && !openCaseId && campaigns.length > 0 && (
          <Button type="submit" disabled={isSaving}>
            Abrir caso
          </Button>
        )}
        <Link href={LEGAL_CASES_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

/** The case's file details, and its campaigns while no agreement stands. */
export const EditCaseButton = resetOnLeave(function EditCaseButton({
  caseId,
  details,
  campaignIds,
  campaignOptions,
}: {
  caseId: string;
  details: { fileNumber: string | null; filedOn: string | null; lawyer: string | null; notes: string | null };
  campaignIds: string[];
  /** Null with an agreement in force: the campaigns don't change then. */
  campaignOptions: CampaignOption[] | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const defaults = {
    fileNumber: details.fileNumber ?? "",
    filedOn: details.filedOn ?? "",
    lawyer: details.lawyer ?? "",
    notes: details.notes ?? "",
    ...(campaignOptions ? { campaignIds } : {}),
  } satisfies UpdateCaseInput;
  const form = useForm<UpdateCaseInput>({ resolver: zodResolver(updateCaseSchema), defaultValues: defaults });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await updateLegalCaseAction(caseId, values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success("Caso actualizado");
      router.refresh();
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          form.reset(defaults);
          setOpen(true);
        }}
      >
        Editar datos
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Datos del caso</AlertDialogTitle>
              <AlertDialogDescription>
                {campaignOptions
                  ? "El expediente y las campañas que lleva el departamento legal."
                  : "El expediente. Con un acuerdo vigente, las campañas no cambian."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {campaignOptions && (
              <Field data-invalid={!!errors.campaignIds}>
                <FieldLabel>Campañas</FieldLabel>
                <Controller
                  control={form.control}
                  name="campaignIds"
                  render={({ field }) => (
                    <CampaignChecklist
                      options={campaignOptions}
                      value={field.value ?? []}
                      onChange={field.onChange}
                      invalid={!!errors.campaignIds}
                    />
                  )}
                />
                <FieldError errors={[errors.campaignIds]} />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.fileNumber}>
                <FieldLabel htmlFor="edit-fileNumber">N.º de expediente</FieldLabel>
                <Input
                  id="edit-fileNumber"
                  aria-invalid={!!errors.fileNumber}
                  {...form.register("fileNumber")}
                />
                <FieldError errors={[errors.fileNumber]} />
              </Field>
              <Field data-invalid={!!errors.filedOn}>
                <FieldLabel htmlFor="edit-filedOn">Memorial presentado el</FieldLabel>
                <Controller
                  control={form.control}
                  name="filedOn"
                  render={({ field }) => (
                    <DateInput
                      id="edit-filedOn"
                      invalid={!!errors.filedOn}
                      {...field}
                      value={field.value ?? ""}
                    />
                  )}
                />
                <FieldError errors={[errors.filedOn]} />
              </Field>
            </div>
            <Field data-invalid={!!errors.lawyer}>
              <FieldLabel htmlFor="edit-lawyer">Abogado</FieldLabel>
              <Input id="edit-lawyer" aria-invalid={!!errors.lawyer} {...form.register("lawyer")} />
              <FieldError errors={[errors.lawyer]} />
            </Field>
            <Field data-invalid={!!errors.notes}>
              <FieldLabel htmlFor="edit-notes">Notas</FieldLabel>
              <Textarea id="edit-notes" aria-invalid={!!errors.notes} {...form.register("notes")} />
              <FieldError errors={[errors.notes ?? errors.root]} />
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <AlertDialogAction type="submit" disabled={isSaving}>
                Guardar
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

/** "enero a noviembre de 2026 (11 meses)", or the single month. */
function monthsText(months: PastInterestPreview["months"]): string {
  const first = months[0]!.month;
  const last = months.at(-1)!.month;
  if (months.length === 1) return monthName(first);
  const from = first.slice(0, 4) === last.slice(0, 4) ? monthName(first).split(" de ")[0] : monthName(first);
  return `${from} a ${monthName(last)} (${months.length} meses)`;
}

/**
 * The interest each campaign of the case earned before it, month by month at the monthly rate:
 * charged at once with today's date (D69). Administration can charge another figure, set by a
 * ruling or an agreement, with its reason; 0 waives those months.
 */
export const PastInterestForm = resetOnLeave(function PastInterestForm({
  caseId,
  previews,
  ratePercent,
}: {
  caseId: string;
  previews: PastInterestPreview[];
  ratePercent: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(pastInterestSchema),
    defaultValues: {
      lines: previews.map((preview) => ({
        campaignId: preview.id,
        computedUsd: preview.usdAmount,
        usdAmount: preview.usdAmount,
      })),
      reason: "",
    } satisfies PastInterestInput,
  });
  const { errors } = form.formState;
  const lines = useWatch({ control: form.control, name: "lines" });
  const changed = (lines ?? []).some((line) => {
    const typed = typedMoney(line.usdAmount);
    return !typed || !typed.equals(Money.parse(line.computedUsd));
  });

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await chargePastInterestAction(caseId, values);
      if (!result.ok) return applyActionError(form, result.error);
      const { charged, waived } = result.data;
      toast.success(
        [charged > 0 && "Interés cargado", waived > 0 && "Meses condonados"].filter(Boolean).join(" · "),
      );
      router.refresh();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {ratePercent} % mensual sobre el capital que debía al cierre de cada mes, desde el vencimiento. Se
        carga a cada campaña con la fecha de hoy; con 0, esos meses quedan condonados.
      </p>
      {previews.map((preview, index) => {
        const lineErrors = errors.lines?.[index];
        return (
          <div key={preview.id} className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div className="flex min-w-48 flex-1 flex-col">
                <span className="font-medium">{campaignLabel(preview)}</span>
                <span className="text-xs text-muted-foreground">
                  Venció el {formatDate(preview.dueOn)} · {monthsText(preview.months)}
                </span>
              </div>
              <div className="flex flex-col text-right">
                <span className="text-xs text-muted-foreground">Calculado</span>
                <span className="font-medium tabular-nums">{formatUsd(preview.usdAmount)}</span>
              </div>
              <Field data-invalid={!!lineErrors?.usdAmount} className="w-36">
                <FieldLabel htmlFor={`line-${index}`}>A cobrar (US$)</FieldLabel>
                <Input
                  id={`line-${index}`}
                  className="text-right"
                  inputMode="decimal"
                  selectOnFocus
                  aria-invalid={!!lineErrors?.usdAmount}
                  {...form.register(`lines.${index}.usdAmount`)}
                />
              </Field>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">Ver mes por mes</summary>
              <table className="mt-2 w-full max-w-md text-xs tabular-nums">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 text-left font-normal">Mes</th>
                    <th className="py-1 text-right font-normal">Capital adeudado</th>
                    <th className="py-1 text-right font-normal">Interés</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.months.map((month) => (
                    <tr key={month.month} className="border-t">
                      <td className="py-1">{monthName(month.month)}</td>
                      <td className="py-1 text-right">{formatUsd(month.baseUsd)}</td>
                      <td className="py-1 text-right">{formatUsd(month.usdAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
            <FieldError errors={[lineErrors?.usdAmount]} />
          </div>
        );
      })}
      {changed && (
        <Field data-invalid={!!errors.reason}>
          <FieldLabel htmlFor="past-reason">Motivo del monto distinto</FieldLabel>
          <Textarea
            id="past-reason"
            placeholder="Por ejemplo: interés fijado en la sentencia del 12/11/2026"
            aria-invalid={!!errors.reason}
            {...form.register("reason")}
          />
          <FieldError errors={[errors.reason]} />
        </Field>
      )}
      <FieldError errors={[errors.lines?.root ?? errors.lines, errors.root]} />
      <Button type="submit" className="self-start" disabled={isSaving}>
        Cobrar interés
      </Button>
    </form>
  );
});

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

type AgreementStart = {
  agreedOn: string;
  capitalUsd: string;
  interestUsd: string;
  ratePercent: string;
  chargedMonths: string[];
};

/** The interest the agreement charges ahead with the capital installments typed so far. */
function projectionOf(start: AgreementStart, rows: readonly InstallmentRow[]) {
  const installments = rows.flatMap((row): Installment[] => {
    const amount = typedMoney(row.usdAmount);
    return amount?.isPositive() && /^\d{4}-\d{2}-\d{2}$/.test(row.dueOn)
      ? [{ dueOn: row.dueOn, kind: row.kind, amount }]
      : [];
  });
  const months = agreementInterestMonths({
    agreedOn: start.agreedOn,
    capital: Money.parse(start.capitalUsd),
    installments,
    ratePercent: start.ratePercent,
    skip: (month) => start.chargedMonths.includes(month),
  });
  const projected = Money.sum(months.map((month) => month.amount));
  return { months, projected, computed: Money.parse(start.interestUsd).add(projected) };
}

/**
 * The payment agreement (D69): the capital owed, the interest agreed and the installments of each.
 * The interest agreed is the interest owed plus 3 % a month charged ahead up to the month of the
 * last capital installment; another figure needs its reason. From its day payments cover capital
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
            {projection.months.length > 0 &&
              `: ${owed.ratePercent.replace(".", ",")} % ${monthRange(projection.months)}`}
          </span>
          <span className="tabular-nums">{formatUsd(projection.projected.toDecimalString())}</span>
        </div>
        {projection.months.length > 0 && (
          <details className="text-muted-foreground">
            <summary className="cursor-pointer text-xs">Ver mes por mes</summary>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs">
              {projection.months.map((month) => (
                <li key={month.month} className="flex justify-between gap-3">
                  <span>
                    {monthName(month.month)} · sobre {formatUsd(month.base.toDecimalString())}
                  </span>
                  <span className="tabular-nums">{formatUsd(month.amount.toDecimalString())}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="flex justify-between gap-3 border-t pt-1 font-medium">
          <span>Interés calculado</span>
          <span className="tabular-nums">{formatUsd(projection.computed.toDecimalString())}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Corre hasta el mes de la última cuota de capital, sobre el capital que el calendario tiene pendiente
          al empezar cada mes. Pagar antes no lo baja.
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

/** A button that asks for a reason before running an action. */
function ReasonButton({
  label,
  title,
  description,
  confirm,
  done,
  destructive,
  run,
}: {
  label: string;
  title: string;
  description: string;
  confirm: string;
  done: string;
  destructive?: boolean;
  run: (input: { reason: string }) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isWorking, startWorking] = useTransition();
  const form = useForm<{ reason: string }>({ defaultValues: { reason: "" } });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startWorking(async () => {
      const result = await run(values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success(done);
      router.refresh();
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(destructive && "text-destructive hover:bg-destructive/10 hover:text-destructive")}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isWorking && setOpen(next)}>
        <AlertDialogContent>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>{title}</AlertDialogTitle>
              <AlertDialogDescription>{description}</AlertDialogDescription>
            </AlertDialogHeader>
            <Field data-invalid={!!errors.reason}>
              <FieldLabel htmlFor="reason">Motivo</FieldLabel>
              <Textarea id="reason" aria-invalid={!!errors.reason} {...form.register("reason")} />
              <FieldError errors={[errors.reason ?? errors.root]} />
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isWorking}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                type="submit"
                variant={destructive ? "destructive" : "default"}
                disabled={isWorking}
              >
                {confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export const CancelAgreementButton = resetOnLeave(function CancelAgreementButton({
  caseId,
}: {
  caseId: string;
}) {
  return (
    <ReasonButton
      label="Anular acuerdo"
      title="¿Anular el acuerdo de pago?"
      description="Lo pagado queda como está. Se quita el interés del acuerdo de los meses que todavía no pasaron. Desde hoy los pagos vuelven a cubrir primero el interés, y el interés mensual corre otra vez desde el próximo mes completo sobre lo que realmente debe."
      confirm="Anular acuerdo"
      done="Acuerdo anulado"
      destructive
      run={(input) => cancelAgreementAction(caseId, input)}
    />
  );
});

export const CloseCaseButton = resetOnLeave(function CloseCaseButton({ caseId }: { caseId: string }) {
  return (
    <ReasonButton
      label="Cerrar caso"
      title="¿Cerrar el caso?"
      description="Se cierra cuando sus campañas ya no deben nada. Queda en la lista como cerrado, con el motivo."
      confirm="Cerrar caso"
      done="Caso cerrado"
      run={(input) => closeLegalCaseAction(caseId, input)}
    />
  );
});
