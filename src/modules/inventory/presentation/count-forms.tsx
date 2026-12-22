"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { DateInput } from "@/shared/presentation/date-input";
import { errorMessage } from "@/shared/presentation/error-messages";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { Badge } from "@/shared/presentation/ui/badge";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import type { StockPresentation } from "../application/inventory-ports";
import {
  countLineSchema,
  countReasonSchema,
  openCountSchema,
  type CountLineInput,
  type CountReasonInput,
  type OpenCountInput,
} from "../application/inventory-schemas";
import {
  approveCountAction,
  cancelCountAction,
  openCountAction,
  removeCountLineAction,
  reopenCountAction,
  saveCountLineAction,
  submitCountAction,
} from "./count-actions";
import { COUNTS_PATH, countPath } from "./inventory-routes";
import { stockPresentationLabel } from "./stock-labels";

export const OpenCountForm = resetOnLeave(function OpenCountForm({
  warehouses,
  presentations,
  today,
}: {
  /** `opened`: it has an approved count, so a partial one can be opened in it. */
  warehouses: { id: string; name: string; opened: boolean }[];
  presentations: StockPresentation[];
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(openCountSchema),
    defaultValues: {
      warehouseId: warehouses.length === 1 ? warehouses[0]!.id : "",
      countDate: today,
      presentationIds: [],
    } satisfies OpenCountInput,
  });
  const { errors } = form.formState;
  const warehouseId = useWatch({ control: form.control, name: "warehouseId" });
  const opened = warehouses.find((warehouse) => warehouse.id === warehouseId)?.opened ?? false;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      // Products chosen for a warehouse and then a first-count warehouse picked don't go along.
      const result = await openCountAction({
        ...values,
        presentationIds: opened ? values.presentationIds : [],
      });
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Conteo abierto");
      router.push(countPath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-6">
      <FormSection title="Conteo">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.warehouseId}>
            <FieldLabel htmlFor="warehouseId">Almacén</FieldLabel>
            <NativeSelect
              id="warehouseId"
              aria-invalid={!!errors.warehouseId}
              {...form.register("warehouseId")}
            >
              <NativeSelectOption value="">Elegir almacén…</NativeSelectOption>
              {warehouses.map((warehouse) => (
                <NativeSelectOption key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.warehouseId]} />
          </Field>
          <Field data-invalid={!!errors.countDate}>
            <FieldLabel htmlFor="countDate">Fecha del conteo</FieldLabel>
            <Controller
              control={form.control}
              name="countDate"
              render={({ field }) => <DateInput id="countDate" invalid={!!errors.countDate} {...field} />}
            />
            <FieldError errors={[errors.countDate]} />
          </Field>
        </div>
        {opened && (
          <Field data-invalid={!!errors.presentationIds}>
            <FieldLabel htmlFor="addPresentation">Productos a contar</FieldLabel>
            <Controller
              control={form.control}
              name="presentationIds"
              render={({ field }) => {
                const chosen = field.value ?? [];
                return (
                  <div className="flex flex-col gap-2">
                    <NativeSelect
                      id="addPresentation"
                      value=""
                      onChange={(event) => {
                        const id = event.target.value;
                        if (id && !chosen.includes(id)) field.onChange([...chosen, id]);
                      }}
                    >
                      <NativeSelectOption value="">
                        {chosen.length > 0 ? "Agregar otro producto…" : "Todo el almacén"}
                      </NativeSelectOption>
                      {presentations
                        .filter((presentation) => !chosen.includes(presentation.id))
                        .map((presentation) => (
                          <NativeSelectOption key={presentation.id} value={presentation.id}>
                            {presentation.code} · {stockPresentationLabel(presentation)}
                          </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    {chosen.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {chosen.map((id) => {
                          const presentation = presentations.find((option) => option.id === id);
                          const label = presentation
                            ? `${presentation.code} · ${stockPresentationLabel(presentation)}`
                            : id;
                          return (
                            <li key={id}>
                              <Badge variant="secondary" className="gap-1 pr-1">
                                {label}
                                <button
                                  type="button"
                                  aria-label={`Quitar ${label}`}
                                  className="rounded-full p-0.5 hover:bg-foreground/10"
                                  onClick={() => field.onChange(chosen.filter((other) => other !== id))}
                                >
                                  <XIcon className="size-3" aria-hidden />
                                </button>
                              </Badge>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              }}
            />
            <FieldDescription>
              Para corregir uno o pocos productos, elígelos: lo que anotes reemplaza lo que el sistema tiene
              de ellos, no se suma, y lo demás queda como está. Sin elegir, se cuenta todo el almacén.
            </FieldDescription>
            <FieldError errors={[errors.presentationIds]} />
          </Field>
        )}
        <FieldDescription>
          El encargado del almacén registra lo que encuentra sin ver lo que dice el sistema. El primer conteo
          aprobado de cada almacén es su stock inicial.
        </FieldDescription>
      </FormSection>
      <FieldError errors={[errors.root]} />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          Abrir conteo
        </Button>
        <Link href={COUNTS_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

/** One lot found: the product, its code as printed (empty when it has none), its expiry and how many. */
export const CountLineForm = resetOnLeave(function CountLineForm({
  countId,
  presentations,
}: {
  countId: string;
  presentations: StockPresentation[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const empty = { presentationId: "", lotCode: "", expiresOn: "", quantity: "" } satisfies CountLineInput;
  const form = useForm({ resolver: zodResolver(countLineSchema), defaultValues: empty });
  const { errors } = form.formState;
  const presentationId = useWatch({ control: form.control, name: "presentationId" });
  const chosen = presentations.find((presentation) => presentation.id === presentationId);

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await saveCountLineAction(countId, values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Lote anotado");
      // The product stays chosen: the next lot is often of the same one.
      form.reset({ ...empty, presentationId: values.presentationId });
      router.refresh();
    }),
  );

  return (
    <form onSubmit={submit} noValidate>
      <FormSection title="Anotar un lote">
        <Field data-invalid={!!errors.presentationId}>
          <FieldLabel htmlFor="presentationId">Producto</FieldLabel>
          <NativeSelect
            id="presentationId"
            aria-invalid={!!errors.presentationId}
            {...form.register("presentationId")}
          >
            <NativeSelectOption value="">Elegir producto…</NativeSelectOption>
            {presentations.map((presentation) => (
              <NativeSelectOption key={presentation.id} value={presentation.id}>
                {presentation.code} · {stockPresentationLabel(presentation)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.presentationId]} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field data-invalid={!!errors.lotCode}>
            <FieldLabel htmlFor="lotCode">Lote</FieldLabel>
            <Input
              id="lotCode"
              placeholder="Vacío si no tiene"
              aria-invalid={!!errors.lotCode}
              {...form.register("lotCode")}
            />
            <FieldError errors={[errors.lotCode]} />
          </Field>
          <Field data-invalid={!!errors.expiresOn}>
            <FieldLabel htmlFor="expiresOn">Vence</FieldLabel>
            <Controller
              control={form.control}
              name="expiresOn"
              render={({ field }) => (
                <DateInput id="expiresOn" invalid={!!errors.expiresOn} {...field} value={field.value ?? ""} />
              )}
            />
            <FieldError errors={[errors.expiresOn]} />
          </Field>
          <Field data-invalid={!!errors.quantity}>
            <FieldLabel htmlFor="quantity">
              Cantidad{chosen ? ` (${quantityUnitLabel(chosen)})` : ""}
            </FieldLabel>
            <Input
              id="quantity"
              inputMode="decimal"
              selectOnFocus
              aria-invalid={!!errors.quantity}
              {...form.register("quantity")}
            />
            <FieldError errors={[errors.quantity]} />
          </Field>
        </div>
        <FieldDescription>
          Un lote anotado otra vez reemplaza la cantidad anterior. Sin código, va como S/L.
        </FieldDescription>
        <FieldError errors={[errors.root]} />
        <div>
          <Button type="submit" disabled={isSaving}>
            Anotar
          </Button>
        </div>
      </FormSection>
    </form>
  );
});

function useCountAction() {
  const router = useRouter();
  const [isWorking, startWorking] = useTransition();
  function run(
    action: () => Promise<{ ok: true } | { ok: false; error: Parameters<typeof errorMessage>[0] }>,
    done: string,
  ) {
    startWorking(async () => {
      const result = await action();
      if (!result.ok)
        return void toast.error(result.error.fieldErrors?.root?.[0] ?? errorMessage(result.error));
      toast.success(done);
      router.refresh();
    });
  }
  return { isWorking, run };
}

export function RemoveCountLineButton({
  countId,
  lineId,
  label,
}: {
  countId: string;
  lineId: string;
  label: string;
}) {
  const { isWorking, run } = useCountAction();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={isWorking}
      aria-label={`Quitar ${label}`}
      onClick={() => run(() => removeCountLineAction(countId, lineId), "Lote quitado")}
    >
      <Trash2Icon aria-hidden />
    </Button>
  );
}

export function SubmitCountButton({ countId }: { countId: string }) {
  const { isWorking, run } = useCountAction();
  return (
    <Button
      type="button"
      disabled={isWorking}
      onClick={() => run(() => submitCountAction(countId), "Conteo terminado")}
    >
      <CheckIcon aria-hidden />
      Terminar conteo
    </Button>
  );
}

export function ReopenCountButton({ countId }: { countId: string }) {
  const { isWorking, run } = useCountAction();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={isWorking}
      onClick={() => run(() => reopenCountAction(countId), "El conteo volvió al encargado")}
    >
      <RotateCcwIcon aria-hidden />
      Volver a contar
    </Button>
  );
}

/**
 * Administration's decision on a count, with its reason: approving its differences, or cancelling
 * it. Cancelling is offered alone while the keeper is still counting.
 */
export const DecideCountForm = resetOnLeave(function DecideCountForm({
  countId,
  canApprove,
}: {
  countId: string;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(countReasonSchema),
    defaultValues: { reason: "" } satisfies CountReasonInput,
  });
  const { errors } = form.formState;

  const decide = (approve: boolean) =>
    form.handleSubmit((values) =>
      startSaving(async () => {
        const result = approve
          ? await approveCountAction(countId, values)
          : await cancelCountAction(countId, values);
        if (!result.ok) {
          if (result.error.code !== "VALIDATION_FAILED") return void toast.error(errorMessage(result.error));
          return applyActionError(form, result.error);
        }
        toast.success(approve ? "Conteo aprobado: el stock quedó ajustado" : "Conteo anulado");
        router.refresh();
      }),
    )();

  return (
    <form onSubmit={(event) => event.preventDefault()} noValidate className="flex flex-col gap-3">
      <Field data-invalid={!!errors.reason}>
        <FieldLabel htmlFor="reason">Motivo</FieldLabel>
        <Textarea
          id="reason"
          placeholder={
            canApprove ? "Por ejemplo: conteo de inicio del sistema" : "Por qué se anula el conteo"
          }
          aria-invalid={!!errors.reason}
          {...form.register("reason")}
        />
        <FieldError errors={[errors.reason, errors.root]} />
      </Field>
      <div className="flex flex-wrap gap-2">
        {canApprove && (
          <Button type="button" disabled={isSaving} onClick={() => decide(true)}>
            Aprobar diferencias
          </Button>
        )}
        <Button type="button" variant="outline" disabled={isSaving} onClick={() => decide(false)}>
          Anular conteo
        </Button>
      </div>
    </form>
  );
});
