"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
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
import { formatQuantity, trimDecimalZeros } from "@/shared/presentation/format";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import type { StockPresentation, TransferView } from "../application/inventory-ports";
import {
  countReasonSchema,
  receiptSchema,
  transferSchema,
  type CountReasonInput,
  type ReceiptInput,
  type TransferInput,
} from "../application/inventory-schemas";
import { TRANSFERS_PATH, transferPath } from "./inventory-routes";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";
import { receiveTransferAction, shipTransferAction, voidTransferAction } from "./transfer-actions";
import type { HeldLot } from "./withdrawal-forms";

const EMPTY_LINE = { presentationId: "", lotId: "", quantity: "" };

/** "Traspaso entre almacenes": the origin ships, lot by lot, from what it holds. */
export const TransferForm = resetOnLeave(function TransferForm({
  warehouses,
  presentations,
  held,
  today,
}: {
  /** Active warehouses; `canShip` marks the ones the person may ship from (their own, or any for administration). */
  warehouses: { id: string; name: string; canShip: boolean }[];
  presentations: StockPresentation[];
  held: HeldLot[];
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const origins = warehouses.filter((warehouse) => warehouse.canShip);
  const form = useForm({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      fromWarehouseId: origins.length === 1 ? origins[0]!.id : "",
      toWarehouseId: "",
      shippedOn: today,
      observations: "",
      lines: [EMPTY_LINE],
    } satisfies TransferInput,
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { errors } = form.formState;
  const [fromWarehouseId, watchedLines] = useWatch({
    control: form.control,
    name: ["fromWarehouseId", "lines"],
  });
  const from = fromWarehouseId ?? "";
  const lotsOf = (presentationId: string) =>
    held.filter((row) => row.at === from && row.presentationId === presentationId);
  const available = presentations.filter((presentation) =>
    held.some((row) => row.at === from && row.presentationId === presentation.id),
  );

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await shipTransferAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Traspaso enviado");
      router.push(transferPath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-6">
      <FormSection title="Traspaso entre almacenes">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field data-invalid={!!errors.fromWarehouseId}>
            <FieldLabel htmlFor="fromWarehouseId">Sale de</FieldLabel>
            <NativeSelect
              id="fromWarehouseId"
              aria-invalid={!!errors.fromWarehouseId}
              {...form.register("fromWarehouseId")}
            >
              <NativeSelectOption value="">Elegir almacén…</NativeSelectOption>
              {origins.map((warehouse) => (
                <NativeSelectOption key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.fromWarehouseId]} />
          </Field>
          <Field data-invalid={!!errors.toWarehouseId}>
            <FieldLabel htmlFor="toWarehouseId">Va a</FieldLabel>
            <NativeSelect
              id="toWarehouseId"
              aria-invalid={!!errors.toWarehouseId}
              {...form.register("toWarehouseId")}
            >
              <NativeSelectOption value="">Elegir almacén…</NativeSelectOption>
              {warehouses
                .filter((warehouse) => warehouse.id !== from)
                .map((warehouse) => (
                  <NativeSelectOption key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
            <FieldError errors={[errors.toWarehouseId]} />
          </Field>
          <Field data-invalid={!!errors.shippedOn}>
            <FieldLabel htmlFor="shippedOn">Fecha de salida</FieldLabel>
            <Controller
              control={form.control}
              name="shippedOn"
              render={({ field }) => <DateInput id="shippedOn" invalid={!!errors.shippedOn} {...field} />}
            />
            <FieldError errors={[errors.shippedOn]} />
          </Field>
        </div>
        <FieldDescription>
          El producto sale del almacén al enviar y queda en tránsito hasta que el encargado del otro almacén
          lo recibe. No es un traspaso de campaña: este mueve producto entre almacenes.
        </FieldDescription>
      </FormSection>

      <FormSection title="Productos">
        {from === "" && (
          <p className="text-sm text-muted-foreground">Elige de qué almacén sale para ver su stock.</p>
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
          <Textarea
            id="observations"
            placeholder="Por ejemplo: quién lo lleva y en qué vehículo"
            {...form.register("observations")}
          />
          <FieldError errors={[errors.observations]} />
        </Field>
      </FormSection>
      <FieldError errors={[errors.root]} />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          Enviar traspaso
        </Button>
        <Link href={TRANSFERS_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

/** The destination says what arrived of each line; it starts as everything that left. */
export const ReceiveTransferForm = resetOnLeave(function ReceiveTransferForm({
  transfer,
  today,
}: {
  transfer: TransferView;
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(receiptSchema),
    defaultValues: {
      receivedOn: today < transfer.shippedOn ? transfer.shippedOn : today,
      note: "",
      lines: transfer.lines.map((line) => ({ lineId: line.id, received: trimDecimalZeros(line.quantity) })),
    } satisfies ReceiptInput,
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await receiveTransferAction(transfer.id, values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Traspaso recibido");
      router.refresh();
    }),
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {transfer.lines.map((line, index) => (
        <Field key={line.id} data-invalid={!!errors.lines?.[index]?.received} className="sm:max-w-md">
          <FieldLabel htmlFor={`received-${index}`}>
            {stockPresentationLabel(line.presentation)} · lote {line.lot.code}{" "}
            <span className="font-normal text-muted-foreground">
              (salieron {stockQuantityLabel(line.presentation, line.quantity)})
            </span>
          </FieldLabel>
          <Input
            id={`received-${index}`}
            inputMode="decimal"
            selectOnFocus
            className="w-32 text-right"
            aria-invalid={!!errors.lines?.[index]?.received}
            {...form.register(`lines.${index}.received`)}
          />
          <FieldError errors={[errors.lines?.[index]?.received]} />
        </Field>
      ))}
      <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
        <Field data-invalid={!!errors.receivedOn}>
          <FieldLabel htmlFor="receivedOn">Fecha de llegada</FieldLabel>
          <Controller
            control={form.control}
            name="receivedOn"
            render={({ field }) => <DateInput id="receivedOn" invalid={!!errors.receivedOn} {...field} />}
          />
          <FieldError errors={[errors.receivedOn]} />
        </Field>
        <Field data-invalid={!!errors.note}>
          <FieldLabel htmlFor="note">Si algo no llegó, qué pasó (opcional)</FieldLabel>
          <Input id="note" {...form.register("note")} />
          <FieldError errors={[errors.note]} />
        </Field>
      </div>
      <FieldError errors={[errors.root]} />
      <div>
        <Button type="submit" disabled={isSaving}>
          Recibir
        </Button>
      </div>
    </form>
  );
});

export const VoidTransferForm = resetOnLeave(function VoidTransferForm({
  transferId,
}: {
  transferId: string;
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
      const result = await voidTransferAction(transferId, values);
      if (!result.ok) {
        if (result.error.code !== "VALIDATION_FAILED") return void toast.error(errorMessage(result.error));
        return applyActionError(form, result.error);
      }
      toast.success("Traspaso anulado: el producto volvió al almacén de origen");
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
          Anular traspaso
        </Button>
      </div>
    </form>
  );
});
