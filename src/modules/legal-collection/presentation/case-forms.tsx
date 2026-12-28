"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { toast } from "sonner";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { CAMPAIGNS_PATH } from "@/modules/campaigns/presentation/campaign-routes";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { NEW_CUSTOMER_PATH } from "@/modules/customers/presentation/customer-routes";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { formatDate, formatRate, formatUsd, trimDecimalZeros } from "@/shared/presentation/format";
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
import type { CaseDetails } from "../application/legal-ports";
import {
  addAccountsSchema,
  openCaseSchema,
  updateCaseSchema,
  type AddAccountsInput,
  type OpenCaseInput,
  type UpdateCaseInput,
} from "../application/legal-schemas";
import type { AccountOptions } from "../application/legal-use-cases";
import { defaultExchangeRate } from "../domain/daily-interest";
import { CASE_STAGES } from "../domain/legal-case";
import { addAccountsAction, openLegalCaseAction, updateLegalCaseAction } from "./legal-actions";
import { CASE_STAGE_LABELS } from "./legal-labels";
import { LEGAL_CASES_PATH, NEW_LEGAL_CASE_PATH, legalCasePath, newLegalCasePath } from "./legal-routes";

type Accounts = Pick<OpenCaseInput, "campaigns" | "newDebts">;

/**
 * What enters legal collection: the campaigns the customer owes in, and debts that aren't in the
 * system yet, typed with their capital. Each says from which day its interest runs.
 */
function AccountsFields({
  options,
  value,
  onChange,
  errors,
  canCreateCampaigns = false,
}: {
  options: Pick<AccountOptions, "campaigns" | "otherCampaigns">;
  value: Accounts;
  onChange: (next: Accounts) => void;
  errors: FieldErrors<Accounts>;
  canCreateCampaigns?: boolean;
}) {
  const { campaigns, newDebts } = value;
  const available = options.campaigns.filter((campaign) => !campaign.inCase);
  const debtChange = (index: number, change: Partial<Accounts["newDebts"][number]>) =>
    onChange({
      ...value,
      newDebts: newDebts.map((debt, own) => (own === index ? { ...debt, ...change } : debt)),
    });
  const first = options.otherCampaigns.find(
    (campaign) => !newDebts.some((debt) => debt.campaignId === campaign.id),
  );

  return (
    <div className="flex flex-col gap-3">
      {available.map((campaign) => {
        const index = campaigns.findIndex((own) => own.campaignId === campaign.id);
        const chosen = campaigns[index];
        return (
          <div
            key={campaign.id}
            className="flex flex-col gap-3 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm"
          >
            <label className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={!!chosen}
                onChange={(event) =>
                  onChange({
                    ...value,
                    campaigns: event.target.checked
                      ? [...campaigns, { campaignId: campaign.id, interestFrom: campaign.interestFrom }]
                      : campaigns.filter((own) => own.campaignId !== campaign.id),
                  })
                }
              />
              <span className="font-medium">{campaignLabel(campaign)}</span>
              <span className="text-xs text-muted-foreground">
                {campaign.isOverdue ? "venció" : "vence"} el {formatDate(campaign.dueOn)}
              </span>
              <span className="ml-auto font-medium tabular-nums">{formatUsd(campaign.totalUsd)}</span>
            </label>
            {chosen && (
              <Field data-invalid={!!errors.campaigns?.[index]?.interestFrom} className="ml-7 w-44">
                <FieldLabel htmlFor={`from-${campaign.id}`}>El interés corre desde</FieldLabel>
                <DateInput
                  id={`from-${campaign.id}`}
                  value={chosen.interestFrom}
                  invalid={!!errors.campaigns?.[index]?.interestFrom}
                  onChange={(interestFrom) =>
                    onChange({
                      ...value,
                      campaigns: campaigns.map((own) => (own === chosen ? { ...own, interestFrom } : own)),
                    })
                  }
                />
                <FieldError errors={[errors.campaigns?.[index]?.interestFrom]} />
              </Field>
            )}
          </div>
        );
      })}

      {newDebts.map((debt, index) => {
        const lineErrors = errors.newDebts?.[index];
        return (
          <div key={index} className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Deuda que no está en el sistema</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Quitar deuda"
                onClick={() => onChange({ ...value, newDebts: newDebts.filter((_, own) => own !== index) })}
              >
                <Trash2Icon aria-hidden />
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field data-invalid={!!lineErrors?.campaignId}>
                <FieldLabel htmlFor={`debt-campaign-${index}`}>Campaña</FieldLabel>
                <NativeSelect
                  id={`debt-campaign-${index}`}
                  value={debt.campaignId}
                  aria-invalid={!!lineErrors?.campaignId}
                  onChange={(event) =>
                    debtChange(index, {
                      campaignId: event.target.value,
                      interestFrom:
                        options.otherCampaigns.find((campaign) => campaign.id === event.target.value)
                          ?.interestFrom ?? debt.interestFrom,
                    })
                  }
                >
                  {options.otherCampaigns.map((campaign) => (
                    <NativeSelectOption key={campaign.id} value={campaign.id}>
                      {campaignLabel(campaign)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[lineErrors?.campaignId]} />
              </Field>
              <Field data-invalid={!!lineErrors?.capitalUsd}>
                <FieldLabel htmlFor={`debt-capital-${index}`}>Capital que debe (US$)</FieldLabel>
                <Input
                  id={`debt-capital-${index}`}
                  inputMode="decimal"
                  selectOnFocus
                  value={debt.capitalUsd}
                  aria-invalid={!!lineErrors?.capitalUsd}
                  onChange={(event) => debtChange(index, { capitalUsd: event.target.value })}
                />
                <FieldError errors={[lineErrors?.capitalUsd]} />
              </Field>
              <Field data-invalid={!!lineErrors?.interestFrom}>
                <FieldLabel htmlFor={`debt-from-${index}`}>El interés corre desde</FieldLabel>
                <DateInput
                  id={`debt-from-${index}`}
                  value={debt.interestFrom}
                  invalid={!!lineErrors?.interestFrom}
                  onChange={(interestFrom) => debtChange(index, { interestFrom })}
                />
                <FieldError errors={[lineErrors?.interestFrom]} />
              </Field>
            </div>
          </div>
        );
      })}

      {first && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() =>
            onChange({
              ...value,
              newDebts: [
                ...newDebts,
                { campaignId: first.id, capitalUsd: "", interestFrom: first.interestFrom },
              ],
            })
          }
        >
          <PlusIcon aria-hidden /> Agregar una deuda que no está en el sistema
        </Button>
      )}
      {canCreateCampaigns && (
        <FieldDescription>
          ¿La deuda es de una campaña que no aparece?{" "}
          <Link href={CAMPAIGNS_PATH} className="font-medium text-primary hover:underline">
            Créala en Campañas
          </Link>
          .
        </FieldDescription>
      )}
      <FieldError errors={[errors.campaigns?.root ?? errors.campaigns]} />
    </div>
  );
}

/** The overdue campaigns come marked; without debt in the system, one line to type it. */
function initialAccounts(options: AccountOptions): Accounts {
  const available = options.campaigns.filter((campaign) => !campaign.inCase);
  const first = options.otherCampaigns[0];
  return {
    campaigns: available
      .filter((campaign) => campaign.isOverdue)
      .map((campaign) => ({ campaignId: campaign.id, interestFrom: campaign.interestFrom })),
    newDebts:
      available.length === 0 && first
        ? [{ campaignId: first.id, capitalUsd: "", interestFrom: first.interestFrom }]
        : [],
  };
}

function dueDatesOf(options: AccountOptions, accounts: Accounts): string[] {
  const chosen = new Set([...accounts.campaigns, ...accounts.newDebts].map((account) => account.campaignId));
  return [...options.campaigns, ...options.otherCampaigns]
    .filter((campaign) => chosen.has(campaign.id))
    .map((campaign) => campaign.dueOn);
}

const rateFor = (options: AccountOptions, accounts: Accounts) =>
  trimDecimalZeros(defaultExchangeRate(dueDatesOf(options, accounts), options.exchangeRates));

/** Whether the debts chosen would take different rates, when the case only has one. */
function mixesRates(options: AccountOptions, accounts: Accounts): boolean {
  const { oldDebtsUntil } = options.exchangeRates;
  return new Set(dueDatesOf(options, accounts).map((dueOn) => dueOn <= oldDebtsUntil)).size > 1;
}

/**
 * Registers a customer in legal collection (D74): the customer first, which loads what they owe, then
 * the debts that pass, the rate and the exchange rate, and the case's details.
 */
export const OpenCaseForm = resetOnLeave(function OpenCaseForm({
  customers,
  options,
  today,
  canSetTerms,
  canCreateCustomers,
  canCreateCampaigns,
}: {
  customers: { id: string; code: number; name: string }[];
  /** The chosen customer's debts; null until one is chosen. */
  options: AccountOptions | null;
  today: string;
  canSetTerms: boolean;
  canCreateCustomers: boolean;
  canCreateCampaigns: boolean;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [rateEdited, setRateEdited] = useState(false);
  const accounts = options ? initialAccounts(options) : { campaigns: [], newDebts: [] };
  const form = useForm({
    resolver: zodResolver(openCaseSchema),
    defaultValues: {
      customerId: options?.customer.id ?? "",
      openedOn: today,
      ...accounts,
      ratePercent: options ? trimDecimalZeros(options.ratePercent) : "",
      exchangeRate: options ? rateFor(options, accounts) : "",
      stage: "",
      fileNumber: "",
      filedOn: "",
      lawyer: "",
      notes: "",
    } satisfies OpenCaseInput as OpenCaseInput,
  });
  const { errors } = form.formState;
  const [campaigns, newDebts] = useWatch({ control: form.control, name: ["campaigns", "newDebts"] });

  function changeAccounts(next: Accounts) {
    const shouldValidate = form.formState.isSubmitted;
    form.setValue("campaigns", next.campaigns, { shouldValidate });
    form.setValue("newDebts", next.newDebts, { shouldValidate });
    if (options && !rateEdited) form.setValue("exchangeRate", rateFor(options, next));
  }

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await openLegalCaseAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Cliente registrado en cobranza legal");
      router.push(legalCasePath(result.data.id));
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
            value={options?.customer.id ?? ""}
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
          {!options && canCreateCustomers && (
            <FieldDescription>
              ¿No está en la lista?{" "}
              <Link href={NEW_CUSTOMER_PATH} className="font-medium text-primary hover:underline">
                Regístralo como cliente
              </Link>{" "}
              y vuelve aquí.
            </FieldDescription>
          )}
          <FieldError errors={[errors.customerId]} />
        </Field>
      </FormSection>

      {options?.openCaseId && (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm">
          Este cliente ya está en cobranza legal.{" "}
          <Link
            href={legalCasePath(options.openCaseId)}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Ver el caso
          </Link>{" "}
          para agregarle otra deuda.
        </p>
      )}

      {options && !options.openCaseId && (
        <>
          <FormSection title="Lo que pasa a cobranza legal">
            <AccountsFields
              options={options}
              value={{ campaigns, newDebts }}
              onChange={changeAccounts}
              errors={errors}
              canCreateCampaigns={canCreateCampaigns}
            />
          </FormSection>

          <FormSection title="Datos del caso">
            <div className="grid gap-5 sm:grid-cols-3">
              <Field data-invalid={!!errors.openedOn}>
                <FieldLabel htmlFor="openedOn">Pasa a legal el</FieldLabel>
                <Controller
                  control={form.control}
                  name="openedOn"
                  render={({ field }) => <DateInput id="openedOn" invalid={!!errors.openedOn} {...field} />}
                />
                <FieldError errors={[errors.openedOn]} />
              </Field>
              {canSetTerms ? (
                <>
                  <Field data-invalid={!!errors.ratePercent}>
                    <FieldLabel htmlFor="ratePercent">Interés mensual (%)</FieldLabel>
                    <Input
                      id="ratePercent"
                      inputMode="decimal"
                      selectOnFocus
                      aria-invalid={!!errors.ratePercent}
                      {...form.register("ratePercent")}
                    />
                    <FieldError errors={[errors.ratePercent]} />
                  </Field>
                  <Field data-invalid={!!errors.exchangeRate}>
                    <FieldLabel htmlFor="exchangeRate">Tipo de cambio (Bs por US$)</FieldLabel>
                    <Input
                      id="exchangeRate"
                      inputMode="decimal"
                      selectOnFocus
                      aria-invalid={!!errors.exchangeRate}
                      {...form.register("exchangeRate", { onChange: () => setRateEdited(true) })}
                    />
                    <FieldDescription>
                      {formatRate(options.exchangeRates.oldDebts)} para deudas vencidas hasta el{" "}
                      {formatDate(options.exchangeRates.oldDebtsUntil)}
                      {options.exchangeRates.inForce &&
                        `; hoy rige ${formatRate(options.exchangeRates.inForce)}`}
                      .
                    </FieldDescription>
                    {mixesRates(options, { campaigns, newDebts }) && (
                      <FieldDescription className="font-medium text-foreground">
                        Hay deudas de antes y de después de esa fecha; el caso lleva un solo tipo de cambio.
                      </FieldDescription>
                    )}
                    <FieldError errors={[errors.exchangeRate]} />
                  </Field>
                </>
              ) : (
                <p className="self-center text-sm text-muted-foreground sm:col-span-2">
                  El interés mensual y el tipo de cambio los fija administración.
                </p>
              )}
              <Field data-invalid={!!errors.stage}>
                <FieldLabel htmlFor="stage">En qué está (opcional)</FieldLabel>
                <StageSelect id="stage" {...form.register("stage")} />
                <FieldError errors={[errors.stage]} />
              </Field>
              <Field data-invalid={!!errors.lawyer}>
                <FieldLabel htmlFor="lawyer">Abogado (opcional)</FieldLabel>
                <Input id="lawyer" aria-invalid={!!errors.lawyer} {...form.register("lawyer")} />
                <FieldError errors={[errors.lawyer]} />
              </Field>
              <Field data-invalid={!!errors.fileNumber}>
                <FieldLabel htmlFor="fileNumber">N.º de expediente (opcional)</FieldLabel>
                <Input id="fileNumber" aria-invalid={!!errors.fileNumber} {...form.register("fileNumber")} />
                <FieldError errors={[errors.fileNumber]} />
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
        {options && !options.openCaseId && (
          <Button type="submit" disabled={isSaving}>
            Registrar
          </Button>
        )}
        <Link href={LEGAL_CASES_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

function StageSelect(props: React.ComponentProps<typeof NativeSelect>) {
  return (
    <NativeSelect {...props}>
      <NativeSelectOption value="">Sin indicar</NativeSelectOption>
      {CASE_STAGES.map((stage) => (
        <NativeSelectOption key={stage} value={stage}>
          {CASE_STAGE_LABELS[stage]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Adds debts to a case, while no agreement stands. */
export const AddAccountsButton = resetOnLeave(function AddAccountsButton({
  caseId,
  options,
}: {
  caseId: string;
  options: AccountOptions;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const form = useForm<AddAccountsInput>({
    resolver: zodResolver(addAccountsSchema),
    defaultValues: initialAccounts(options),
  });
  const { errors } = form.formState;
  const [campaigns, newDebts] = useWatch({ control: form.control, name: ["campaigns", "newDebts"] });

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await addAccountsAction(caseId, values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success("Deuda agregada");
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
          form.reset(initialAccounts(options));
          setOpen(true);
        }}
      >
        Agregar deuda
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Agregar deuda al caso</AlertDialogTitle>
              <AlertDialogDescription>
                Otra campaña que debe, o una deuda que todavía no está en el sistema.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AccountsFields
              options={options}
              value={{ campaigns, newDebts }}
              onChange={(next) => {
                form.setValue("campaigns", next.campaigns);
                form.setValue("newDebts", next.newDebts);
              }}
              errors={errors}
            />
            <FieldError errors={[errors.root]} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <AlertDialogAction type="submit" disabled={isSaving}>
                Agregar
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

/** The case's details; its rate and exchange rate too for whoever manages interest. */
export const EditCaseButton = resetOnLeave(function EditCaseButton({
  caseId,
  details,
  terms,
}: {
  caseId: string;
  details: CaseDetails;
  /** Null for who can't change them. */
  terms: { ratePercent: string; exchangeRate: string } | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const defaults: UpdateCaseInput = {
    stage: details.stage ?? "",
    fileNumber: details.fileNumber ?? "",
    filedOn: details.filedOn ?? "",
    lawyer: details.lawyer ?? "",
    notes: details.notes ?? "",
    ...(terms
      ? {
          ratePercent: trimDecimalZeros(terms.ratePercent),
          exchangeRate: trimDecimalZeros(terms.exchangeRate),
        }
      : {}),
  };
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
                {terms
                  ? "Cambiar el interés mensual solo afecta al que todavía no se cargó."
                  : "El interés mensual y el tipo de cambio los fija administración."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              {terms && (
                <>
                  <Field data-invalid={!!errors.ratePercent}>
                    <FieldLabel htmlFor="edit-ratePercent">Interés mensual (%)</FieldLabel>
                    <Input
                      id="edit-ratePercent"
                      inputMode="decimal"
                      selectOnFocus
                      aria-invalid={!!errors.ratePercent}
                      {...form.register("ratePercent")}
                    />
                    <FieldError errors={[errors.ratePercent]} />
                  </Field>
                  <Field data-invalid={!!errors.exchangeRate}>
                    <FieldLabel htmlFor="edit-exchangeRate">Tipo de cambio (Bs por US$)</FieldLabel>
                    <Input
                      id="edit-exchangeRate"
                      inputMode="decimal"
                      selectOnFocus
                      aria-invalid={!!errors.exchangeRate}
                      {...form.register("exchangeRate")}
                    />
                    <FieldError errors={[errors.exchangeRate]} />
                  </Field>
                </>
              )}
              <Field data-invalid={!!errors.stage}>
                <FieldLabel htmlFor="edit-stage">En qué está</FieldLabel>
                <StageSelect id="edit-stage" {...form.register("stage")} />
                <FieldError errors={[errors.stage]} />
              </Field>
              <Field data-invalid={!!errors.lawyer}>
                <FieldLabel htmlFor="edit-lawyer">Abogado</FieldLabel>
                <Input id="edit-lawyer" aria-invalid={!!errors.lawyer} {...form.register("lawyer")} />
                <FieldError errors={[errors.lawyer]} />
              </Field>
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
