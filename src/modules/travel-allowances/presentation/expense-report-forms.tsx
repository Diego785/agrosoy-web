"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/presentation/ui/alert-dialog";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import type { TravelExpense } from "../application/travel-ports";
import {
  expenseReportHeaderSchema,
  expenseSchema,
  returnReasonSchema,
  startExpenseReportSchema,
  type ExpenseInput,
  type ExpenseReportHeaderInput,
  type ReturnReasonInput,
  type StartExpenseReportInput,
} from "../application/travel-schemas";
import { EXPENSE_CATEGORIES, PAYERS, isVehicleCost, needsDescription } from "../domain/expense-report";
import {
  addExpenseAction,
  returnExpenseReportAction,
  startExpenseReportAction,
  updateExpenseAction,
  updateExpenseReportAction,
} from "./travel-actions";
import { CATEGORY_LABELS, PAYER_LABELS } from "./travel-labels";
import { EXPENSE_REPORTS_PATH, expenseReportPath } from "./travel-routes";

const DUPLICATE_WEEK = "Ya tienes el informe de esa semana: ábrelo desde la lista.";

export const StartExpenseReportForm = resetOnLeave(function StartExpenseReportForm({
  today,
}: {
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(startExpenseReportSchema),
    defaultValues: { weekOf: today, cashAdvance: "", observations: "" } satisfies StartExpenseReportInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await startExpenseReportAction(values);
      if (!result.ok) return applyActionError(form, result.error, { weekOf: DUPLICATE_WEEK });
      toast.success("Informe creado");
      router.push(expenseReportPath(result.data.id));
    }),
  );

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <FieldGroup className="gap-4 p-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.weekOf}>
            <FieldLabel htmlFor="weekOf">Semana</FieldLabel>
            <Controller
              control={form.control}
              name="weekOf"
              render={({ field }) => <DateInput id="weekOf" invalid={!!errors.weekOf} {...field} />}
            />
            <FieldDescription>Cualquier día de la semana; el informe va de lunes a sábado.</FieldDescription>
            <FieldError errors={[errors.weekOf]} />
          </Field>
          <Field data-invalid={!!errors.cashAdvance}>
            <FieldLabel htmlFor="cashAdvance">Efectivo adelantado (Bs)</FieldLabel>
            <Input
              id="cashAdvance"
              inputMode="decimal"
              placeholder="0"
              aria-invalid={!!errors.cashAdvance}
              {...form.register("cashAdvance")}
            />
            <FieldDescription>Lo que recibió para la semana.</FieldDescription>
            <FieldError errors={[errors.cashAdvance]} />
          </Field>
        </div>
        <Field data-invalid={!!errors.observations}>
          <FieldLabel htmlFor="observations">Observaciones</FieldLabel>
          <Textarea
            id="observations"
            aria-invalid={!!errors.observations}
            {...form.register("observations")}
          />
          <FieldError errors={[errors.observations]} />
        </Field>
      </FieldGroup>
      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Creando…" : "Crear informe"}
          </Button>
          <Link href={EXPENSE_REPORTS_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});

/** The cash advanced and the observations of a draft. */
export const ExpenseReportHeaderForm = resetOnLeave(function ExpenseReportHeaderForm({
  reportId,
  cashAdvance,
  observations,
}: {
  reportId: string;
  cashAdvance: string;
  observations: string | null;
}) {
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(expenseReportHeaderSchema),
    defaultValues: { cashAdvance, observations: observations ?? "" } satisfies ExpenseReportHeaderInput,
  });
  const { errors, isDirty } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await updateExpenseReportAction(reportId, values);
      if (!result.ok) return applyActionError(form, result.error);
      form.reset(form.getValues());
      toast.success("Informe guardado");
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
        <Field data-invalid={!!errors.cashAdvance}>
          <FieldLabel htmlFor="headerCashAdvance">Efectivo adelantado (Bs)</FieldLabel>
          <Input
            id="headerCashAdvance"
            inputMode="decimal"
            aria-invalid={!!errors.cashAdvance}
            {...form.register("cashAdvance")}
          />
          <FieldError errors={[errors.cashAdvance]} />
        </Field>
        <Field data-invalid={!!errors.observations}>
          <FieldLabel htmlFor="headerObservations">Observaciones</FieldLabel>
          <Input
            id="headerObservations"
            aria-invalid={!!errors.observations}
            {...form.register("observations")}
          />
          <FieldError errors={[errors.observations]} />
        </Field>
      </div>
      <FieldError errors={[errors.root]} />
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={isSaving || !isDirty}>
          {isSaving ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
});

const emptyExpense = (date: string): ExpenseInput => ({
  expenseDate: date,
  category: "fuel",
  amount: "",
  paidBy: "technician",
  vehicleId: "",
  odometer: "",
  controlCode: "",
  description: "",
});

function descriptionLabel(category: ExpenseInput["category"]) {
  if (category === "entertainment") return "Para qué fue";
  if (category === "other") return "Qué fue";
  return "Observación";
}

/**
 * Adds an expense to a draft, or edits one. After adding, the form keeps the date and category for
 * the next receipt of the same day; the photo is added on the expense itself.
 */
export const ExpenseForm = resetOnLeave(function ExpenseForm({
  reportId,
  expense,
  defaultDate,
  vehicles,
}: {
  reportId: string;
  expense?: TravelExpense;
  defaultDate: string;
  vehicles: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(expenseSchema),
    defaultValues: expense
      ? ({
          expenseDate: expense.expenseDate,
          category: expense.category,
          amount: expense.amount,
          paidBy: expense.paidBy,
          vehicleId: expense.vehicle?.id ?? "",
          odometer: expense.odometer?.toString() ?? "",
          controlCode: expense.controlCode ?? "",
          description: expense.description ?? "",
        } satisfies ExpenseInput)
      : { ...emptyExpense(defaultDate), vehicleId: vehicles[0]?.id ?? "" },
  });
  const { errors } = form.formState;
  const category = useWatch({ control: form.control, name: "category" }) ?? "fuel";
  const vehicleCost = isVehicleCost(category);

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      if (expense) {
        const result = await updateExpenseAction(reportId, expense.id, values);
        if (!result.ok) return applyActionError(form, result.error);
        toast.success("Gasto guardado");
        router.push(expenseReportPath(reportId));
        return;
      }
      const result = await addExpenseAction(reportId, values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Gasto agregado");
      form.reset({
        ...emptyExpense(values.expenseDate),
        category: values.category,
        vehicleId: values.vehicleId || (vehicles[0]?.id ?? ""),
      });
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-5 sm:grid-cols-3">
        <Field data-invalid={!!errors.expenseDate}>
          <FieldLabel htmlFor="expenseDate">Fecha</FieldLabel>
          <Controller
            control={form.control}
            name="expenseDate"
            render={({ field }) => <DateInput id="expenseDate" invalid={!!errors.expenseDate} {...field} />}
          />
          <FieldError errors={[errors.expenseDate]} />
        </Field>
        <Field data-invalid={!!errors.category}>
          <FieldLabel htmlFor="category">Categoría</FieldLabel>
          <NativeSelect id="category" aria-invalid={!!errors.category} {...form.register("category")}>
            {EXPENSE_CATEGORIES.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {CATEGORY_LABELS[option]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.category]} />
        </Field>
        <Field data-invalid={!!errors.amount}>
          <FieldLabel htmlFor="amount">Monto (Bs)</FieldLabel>
          <Input
            id="amount"
            inputMode="decimal"
            aria-invalid={!!errors.amount}
            {...form.register("amount")}
          />
          <FieldError errors={[errors.amount]} />
        </Field>
      </div>
      {vehicleCost && (
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.vehicleId}>
            <FieldLabel htmlFor="vehicleId">Vehículo</FieldLabel>
            <NativeSelect id="vehicleId" aria-invalid={!!errors.vehicleId} {...form.register("vehicleId")}>
              <NativeSelectOption value="">Elige el vehículo</NativeSelectOption>
              {vehicles.map((vehicle) => (
                <NativeSelectOption key={vehicle.id} value={vehicle.id}>
                  {vehicle.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.vehicleId]} />
          </Field>
          <Field data-invalid={!!errors.paidBy}>
            <FieldLabel htmlFor="paidBy">Pagó</FieldLabel>
            <NativeSelect id="paidBy" aria-invalid={!!errors.paidBy} {...form.register("paidBy")}>
              {PAYERS.map((payer) => (
                <NativeSelectOption key={payer} value={payer}>
                  {PAYER_LABELS[payer]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>Si lo pagó Agrosoil, no se le reembolsa.</FieldDescription>
            <FieldError errors={[errors.paidBy]} />
          </Field>
        </div>
      )}
      <div className={category === "fuel" ? "grid gap-5 sm:grid-cols-3" : "grid gap-5 sm:grid-cols-2"}>
        {category === "fuel" && (
          <Field data-invalid={!!errors.odometer}>
            <FieldLabel htmlFor="odometer">Kilometraje actual</FieldLabel>
            <Input
              id="odometer"
              inputMode="numeric"
              aria-invalid={!!errors.odometer}
              {...form.register("odometer")}
            />
            <FieldDescription>Obligatorio en la primera y la última carga de la semana.</FieldDescription>
            <FieldError errors={[errors.odometer]} />
          </Field>
        )}
        <Field data-invalid={!!errors.controlCode}>
          <FieldLabel htmlFor="controlCode">
            N° de factura o recibo<span className="font-normal text-muted-foreground"> (opcional)</span>
          </FieldLabel>
          <Input id="controlCode" aria-invalid={!!errors.controlCode} {...form.register("controlCode")} />
          <FieldError errors={[errors.controlCode]} />
        </Field>
        <Field data-invalid={!!errors.description}>
          <FieldLabel htmlFor="description">
            {descriptionLabel(category)}
            {!needsDescription(category) && (
              <span className="font-normal text-muted-foreground"> (opcional)</span>
            )}
          </FieldLabel>
          <Input id="description" aria-invalid={!!errors.description} {...form.register("description")} />
          <FieldError errors={[errors.description]} />
        </Field>
      </div>
      <FieldError errors={[errors.root]} />
      <div className="flex gap-3">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Guardando…" : expense ? "Guardar gasto" : "Agregar gasto"}
        </Button>
        {expense && (
          <Link href={expenseReportPath(reportId)} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        )}
      </div>
    </form>
  );
});

/** Management sends a report back to its technician, saying what to correct. */
export const ReturnReportButton = resetOnLeave(function ReturnReportButton({
  reportId,
}: {
  reportId: string;
}) {
  const [open, setOpen] = useState(false);
  const [isWorking, startWorking] = useTransition();
  const form = useForm({
    resolver: zodResolver(returnReasonSchema),
    defaultValues: { reason: "" } satisfies ReturnReasonInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startWorking(async () => {
      const result = await returnExpenseReportAction(reportId, values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      form.reset();
      toast.success("Informe devuelto al técnico");
    }),
  );

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Devolver
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isWorking && setOpen(next)}>
        <AlertDialogContent>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>¿Devolver el informe?</AlertDialogTitle>
              <AlertDialogDescription>
                Vuelve a ser borrador: el técnico lo corrige y lo envía de nuevo.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Field data-invalid={!!errors.reason}>
              <FieldLabel htmlFor="reason">Qué tiene que corregir</FieldLabel>
              <Textarea id="reason" aria-invalid={!!errors.reason} {...form.register("reason")} />
              <FieldError errors={[errors.reason ?? errors.root]} />
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isWorking}>Cancelar</AlertDialogCancel>
              <Button type="submit" disabled={isWorking}>
                {isWorking ? "Devolviendo…" : "Devolver"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});
