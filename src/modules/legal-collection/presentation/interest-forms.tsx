"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { Money } from "@/shared/domain/money";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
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
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { cn } from "@/shared/presentation/utils";
import type { InterestPreview } from "../application/legal-interest";
import type { CaseCampaignView } from "../application/legal-ports";
import {
  fixInterestSchema,
  interestStartSchema,
  type FixInterestInput,
  type InterestStartInput,
} from "../application/legal-schemas";
import { InterestPeriods, daysText } from "./interest-periods";
import { fixInterestAction, previewInterestAction, setInterestStartAction } from "./legal-actions";
import { typedMoney } from "./typed-money";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fixes a campaign's interest up to a day, today or one still to come (D74): it becomes a charge and
 * isn't worked out again. Another figure needs its reason, and it can be closed there for good.
 */
export const FixInterestButton = resetOnLeave(function FixInterestButton({
  caseId,
  campaign,
  today,
}: {
  caseId: string;
  campaign: CaseCampaignView;
  today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const [isLoading, startLoading] = useTransition();
  const initial: InterestPreview = {
    from: campaign.chargedThrough,
    through: today,
    days: campaign.running.reduce((days, period) => days + period.days, 0),
    usdAmount: campaign.runningInterestUsd,
    periods: campaign.running,
  };
  const [preview, setPreview] = useState(initial);
  const [amountEdited, setAmountEdited] = useState(false);
  const defaults = {
    campaignId: campaign.id,
    throughOn: today,
    computedUsd: initial.usdAmount,
    usdAmount: initial.usdAmount,
    reason: "",
    close: false,
  } satisfies FixInterestInput;
  const form = useForm({ resolver: zodResolver(fixInterestSchema), defaultValues: defaults });
  const { errors } = form.formState;
  const typed = typedMoney(useWatch({ control: form.control, name: "usdAmount" }));
  const differs = amountEdited && !typed?.equals(Money.parse(preview.usdAmount));

  function changeDay(throughOn: string) {
    if (!ISO_DATE.test(throughOn) || throughOn === preview.through) return;
    startLoading(async () => {
      const result = await previewInterestAction(caseId, { campaignId: campaign.id, throughOn });
      if (!result.ok) return applyActionError(form, result.error);
      setPreview(result.data);
      form.setValue("computedUsd", result.data.usdAmount);
      if (!amountEdited) form.setValue("usdAmount", result.data.usdAmount);
    });
  }

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await fixInterestAction(caseId, {
        ...values,
        reason: differs ? values.reason : undefined,
      });
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success(values.close ? "Interés cerrado" : "Interés cargado");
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
          setPreview(initial);
          setAmountEdited(false);
          setOpen(true);
        }}
      >
        Fijar interés
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Fijar el interés de {campaignLabel(campaign)}</AlertDialogTitle>
              <AlertDialogDescription>
                Queda cargado en su cuenta y no se vuelve a calcular. No hace falta para cobrar: cada pago ya
                carga el interés hasta su día.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.throughOn}>
                <FieldLabel htmlFor="throughOn">Hasta el</FieldLabel>
                <Controller
                  control={form.control}
                  name="throughOn"
                  render={({ field }) => (
                    <DateInput
                      id="throughOn"
                      invalid={!!errors.throughOn}
                      {...field}
                      onChange={(value) => {
                        field.onChange(value);
                        changeDay(value);
                      }}
                    />
                  )}
                />
                <FieldDescription>Puede ser una fecha futura.</FieldDescription>
                <FieldError errors={[errors.throughOn]} />
              </Field>
              <Field data-invalid={!!errors.usdAmount}>
                <FieldLabel htmlFor="fix-amount">Interés a cargar (US$)</FieldLabel>
                <Input
                  id="fix-amount"
                  inputMode="decimal"
                  selectOnFocus
                  aria-invalid={!!errors.usdAmount}
                  {...form.register("usdAmount", { onChange: () => setAmountEdited(true) })}
                />
                <FieldDescription>Con 0, esos días quedan condonados.</FieldDescription>
                <FieldError errors={[errors.usdAmount]} />
              </Field>
            </div>
            <div
              className={cn(
                "flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm",
                isLoading && "opacity-50",
              )}
            >
              <div className="flex flex-wrap justify-between gap-x-3">
                <span>
                  Calculado del {formatDate(preview.from)} al {formatDate(preview.through)} (
                  {daysText(preview.days)})
                </span>
                <span className="font-medium tabular-nums">{formatUsd(preview.usdAmount)}</span>
              </div>
              <InterestPeriods periods={preview.periods} />
            </div>
            {differs && (
              <Field data-invalid={!!errors.reason}>
                <FieldLabel htmlFor="fix-reason">Motivo del monto distinto</FieldLabel>
                <Textarea
                  id="fix-reason"
                  placeholder="Por ejemplo: interés fijado en la sentencia del 12/11/2026"
                  aria-invalid={!!errors.reason}
                  {...form.register("reason")}
                />
                <FieldError errors={[errors.reason]} />
              </Field>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" {...form.register("close")} />
              <span>
                Cerrar el interés en esa fecha
                <span className="block text-xs text-muted-foreground">
                  Ya no corre más, aunque siga debiendo capital. Se puede reanudar.
                </span>
              </span>
            </label>
            <FieldError errors={[errors.root]} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <AlertDialogAction type="submit" disabled={isSaving || isLoading}>
                Fijar interés
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

/** Changes the day a campaign's interest runs from, while none of it was charged. */
export const InterestStartButton = resetOnLeave(function InterestStartButton({
  caseId,
  campaign,
}: {
  caseId: string;
  campaign: CaseCampaignView;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const defaults = {
    campaignId: campaign.id,
    interestFrom: campaign.interestFrom,
  } satisfies InterestStartInput;
  const form = useForm({ resolver: zodResolver(interestStartSchema), defaultValues: defaults });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await setInterestStartAction(caseId, values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success("Fecha cambiada");
      router.refresh();
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          form.reset(defaults);
          setOpen(true);
        }}
      >
        Cambiar inicio
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <AlertDialogContent>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Desde cuándo corre el interés</AlertDialogTitle>
              <AlertDialogDescription>
                {campaignLabel(campaign)} venció el {formatDate(campaign.dueOn)}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Field data-invalid={!!errors.interestFrom} className="w-44">
              <FieldLabel htmlFor="interestFrom">El interés corre desde</FieldLabel>
              <Controller
                control={form.control}
                name="interestFrom"
                render={({ field }) => (
                  <DateInput id="interestFrom" invalid={!!errors.interestFrom} {...field} />
                )}
              />
              <FieldError errors={[errors.interestFrom ?? errors.root]} />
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
