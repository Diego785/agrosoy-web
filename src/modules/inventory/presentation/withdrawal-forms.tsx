"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { DateInput } from "@/shared/presentation/date-input";
import { errorMessage } from "@/shared/presentation/error-messages";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { formatQuantity } from "@/shared/presentation/format";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import type { StockPresentation } from "../application/inventory-ports";
import {
  countReasonSchema,
  withdrawalSchema,
  type CountReasonInput,
  type WithdrawalInput,
} from "../application/inventory-schemas";
import { confirmWithdrawalAction, recordWithdrawalAction, voidWithdrawalAction } from "./withdrawal-actions";
import { WITHDRAWALS_PATH, withdrawalPath } from "./inventory-routes";
import { stockPresentationLabel } from "./stock-labels";

/** What a place holds of a lot: `at` is a warehouse id or "technician:<id>". */
export type HeldLot = {
  at: string;
  presentationId: string;
  lot: { id: string; code: string; expiresOn: string | null };
  quantity: string;
};

const EMPTY_LINE = { presentationId: "", lotId: "", quantity: "" };

/**
 * Product a technician takes out of a warehouse without a note, or brings back unsold (D44). The
 * lots offered are the ones the product leaves from: the warehouse going out, the technician's coming
 * back.
 */
export const WithdrawalForm = resetOnLeave(function WithdrawalForm({
  direction,
  warehouses,
  technicians,
  self,
  presentations,
  held,
  today,
}: {
  direction: "out" | "back";
  warehouses: { id: string; name: string }[];
  technicians: { id: string; name: string }[];
  /** A technician records their own: they are the one taking it. */
  self: { id: string; name: string } | null;
  presentations: StockPresentation[];
  held: HeldLot[];
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(withdrawalSchema),
    defaultValues: {
      direction,
      warehouseId: warehouses.length === 1 ? warehouses[0]!.id : "",
      technicianId: self?.id ?? "",
      withdrawalDate: today,
      observations: "",
      lines: [EMPTY_LINE],
    } satisfies WithdrawalInput,
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { errors } = form.formState;
  const [warehouseId, technicianId, watchedLines] = useWatch({
    control: form.control,
    name: ["warehouseId", "technicianId", "lines"],
  });
  const goingOut = direction === "out";
  const from = goingOut ? (warehouseId ?? "") : technicianId ? `technician:${technicianId}` : "";
  const lotsOf = (presentationId: string, at = from) =>
    held.filter((row) => row.at === at && row.presentationId === presentationId);
  // Only products with something where they leave from.
  const available = presentations.filter((presentation) =>
    held.some((row) => row.at === from && row.presentationId === presentation.id),
  );

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await recordWithdrawalAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success(goingOut ? "Retiro registrado" : "Devolución registrada");
      router.push(withdrawalPath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-6">
      <FormSection title={goingOut ? "Retiro" : "Devolución al almacén"}>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field data-invalid={!!errors.warehouseId}>
            <FieldLabel htmlFor="warehouseId">{goingOut ? "Sale de" : "Vuelve a"}</FieldLabel>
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
          <Field data-invalid={!!errors.technicianId}>
            <FieldLabel htmlFor="technicianId">Técnico</FieldLabel>
            {self ? (
              <Input id="technicianId" value={self.name} disabled />
            ) : (
              <NativeSelect
                id="technicianId"
                aria-invalid={!!errors.technicianId}
                {...form.register("technicianId")}
              >
                <NativeSelectOption value="">Elegir técnico…</NativeSelectOption>
                {technicians.map((technician) => (
                  <NativeSelectOption key={technician.id} value={technician.id}>
                    {technician.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
            <FieldError errors={[errors.technicianId]} />
          </Field>
          <Field data-invalid={!!errors.withdrawalDate}>
            <FieldLabel htmlFor="withdrawalDate">Fecha</FieldLabel>
            <Controller
              control={form.control}
              name="withdrawalDate"
              render={({ field }) => (
                <DateInput id="withdrawalDate" invalid={!!errors.withdrawalDate} {...field} />
              )}
            />
            <FieldError errors={[errors.withdrawalDate]} />
          </Field>
        </div>
        <FieldDescription>
          {goingOut
            ? "El producto queda a nombre del técnico hasta que lo cubran sus boletas o lo devuelva. El encargado del almacén lo confirma."
            : "Lo que el técnico no vendió vuelve al almacén. El encargado lo confirma al recibirlo."}
        </FieldDescription>
      </FormSection>

      <FormSection title="Productos">
        {from === "" && (
          <p className="text-sm text-muted-foreground">
            {goingOut ? "Elige el almacén para ver su stock." : "Elige el técnico para ver lo que tiene."}
          </p>
        )}
        {lines.fields.map((field, index) => {
          const line = watchedLines?.[index];
          const presentation = presentations.find((option) => option.id === line?.presentationId);
          const lineErrors = errors.lines?.[index];
          return (
            <div
              key={field.id}
              className="flex flex-wrap items-start gap-2 rounded-lg border bg-muted/30 p-3"
            >
              <NativeSelect
                className="min-w-64"
                aria-label="Producto"
                aria-invalid={!!lineErrors?.presentationId}
                {...form.register(`lines.${index}.presentationId`, {
                  onChange: (event) =>
                    form.setValue(`lines.${index}.lotId`, lotsOf(event.target.value)[0]?.lot.id ?? ""),
                })}
              >
                <NativeSelectOption value="">Elegir producto…</NativeSelectOption>
                {available.map((option) => (
                  <NativeSelectOption key={option.id} value={option.id}>
                    {option.code} · {stockPresentationLabel(option)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Controller
                control={form.control}
                name={`lines.${index}.lotId`}
                render={({ field: lotField }) => (
                  <NativeSelect
                    className="min-w-44"
                    aria-label="Lote"
                    aria-invalid={!!lineErrors?.lotId}
                    disabled={!line?.presentationId}
                    name={lotField.name}
                    value={lotField.value ?? ""}
                    onChange={lotField.onChange}
                    onBlur={lotField.onBlur}
                  >
                    <NativeSelectOption value="">Lote…</NativeSelectOption>
                    {line?.presentationId &&
                      lotsOf(line.presentationId).map((row) => (
                        <NativeSelectOption key={row.lot.id} value={row.lot.id}>
                          {row.lot.code} · quedan {formatQuantity(row.quantity)}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                )}
              />
              <Input
                className="w-24 text-right"
                inputMode="decimal"
                selectOnFocus
                placeholder="Cant."
                aria-label="Cantidad"
                aria-invalid={!!lineErrors?.quantity}
                {...form.register(`lines.${index}.quantity`)}
              />
              <span className="self-center text-xs text-muted-foreground">
                {presentation ? quantityUnitLabel(presentation) : ""}
              </span>
              {lines.fields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ml-auto"
                  aria-label="Quitar producto"
                  onClick={() => lines.remove(index)}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              )}
              <FieldError
                className="w-full"
                errors={[lineErrors?.presentationId ?? lineErrors?.lotId ?? lineErrors?.quantity]}
              />
            </div>
          );
        })}
        <FieldError errors={[errors.lines?.root ?? errors.lines]} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => lines.append(EMPTY_LINE)}
        >
          <PlusIcon aria-hidden /> Otro producto
        </Button>
        <Field data-invalid={!!errors.observations}>
          <FieldLabel htmlFor="observations">Observaciones (opcional)</FieldLabel>
          <Textarea id="observations" {...form.register("observations")} />
          <FieldError errors={[errors.observations]} />
        </Field>
      </FormSection>
      <FieldError errors={[errors.root]} />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          {goingOut ? "Registrar retiro" : "Registrar devolución"}
        </Button>
        <Link href={WITHDRAWALS_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

export function ConfirmWithdrawalButton({ withdrawalId }: { withdrawalId: string }) {
  const router = useRouter();
  const [isWorking, startWorking] = useTransition();
  return (
    <Button
      type="button"
      disabled={isWorking}
      onClick={() =>
        startWorking(async () => {
          const result = await confirmWithdrawalAction(withdrawalId);
          if (!result.ok) return void toast.error(errorMessage(result.error));
          toast.success("Confirmado");
          router.refresh();
        })
      }
    >
      <CheckIcon aria-hidden />
      Confirmar
    </Button>
  );
}

export const VoidWithdrawalForm = resetOnLeave(function VoidWithdrawalForm({
  withdrawalId,
}: {
  withdrawalId: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(countReasonSchema),
    defaultValues: { reason: "" } satisfies CountReasonInput,
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await voidWithdrawalAction(withdrawalId, values);
      if (!result.ok) {
        if (result.error.code !== "VALIDATION_FAILED") return void toast.error(errorMessage(result.error));
        return applyActionError(form, result.error);
      }
      toast.success("Anulado: el stock volvió a donde estaba");
      router.refresh();
    }),
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field data-invalid={!!errors.reason}>
        <FieldLabel htmlFor="reason">Motivo</FieldLabel>
        <Textarea
          id="reason"
          placeholder="Por qué se anula"
          aria-invalid={!!errors.reason}
          {...form.register("reason")}
        />
        <FieldError errors={[errors.reason, errors.root]} />
      </Field>
      <div>
        <Button type="submit" variant="outline" disabled={isSaving}>
          Anular
        </Button>
      </div>
    </form>
  );
});
