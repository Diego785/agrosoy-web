"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArchiveIcon, ArchiveRestoreIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { DateInput } from "@/shared/presentation/date-input";
import { errorMessage } from "@/shared/presentation/error-messages";
import { applyActionError } from "@/shared/presentation/form-errors";
import { FormSection } from "@/shared/presentation/form-section";
import { formatMoney } from "@/shared/presentation/format";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import type { StockPresentation, Supplier } from "../application/inventory-ports";
import {
  countReasonSchema,
  purchaseSchema,
  supplierSchema,
  type CountReasonInput,
  type PurchaseInput,
  type SupplierInput,
} from "../application/inventory-schemas";
import {
  createSupplierAction,
  recordPurchaseAction,
  setSupplierActiveAction,
  updateSupplierAction,
  voidPurchaseAction,
} from "./purchase-actions";
import { PURCHASES_PATH, SUPPLIERS_PATH, purchasePath } from "./inventory-routes";
import { stockPresentationLabel } from "./stock-labels";

export const SupplierForm = resetOnLeave(function SupplierForm({ supplier }: { supplier?: Supplier }) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: supplier?.name ?? "",
      taxId: supplier?.taxId ?? "",
      phone: supplier?.phone ?? "",
      contact: supplier?.contact ?? "",
    } satisfies SupplierInput,
  });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = supplier
        ? await updateSupplierAction(supplier.id, values)
        : await createSupplierAction(values);
      if (!result.ok)
        return applyActionError(form, result.error, { name: "Ya existe un proveedor con ese nombre." });
      toast.success(supplier ? "Proveedor actualizado" : "Proveedor agregado");
      router.push(SUPPLIERS_PATH);
    }),
  );
  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <FieldGroup className="gap-4 p-5">
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">Nombre o razón social</FieldLabel>
          <Input id="name" aria-invalid={!!errors.name} {...form.register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.taxId}>
            <FieldLabel htmlFor="taxId">NIT</FieldLabel>
            <Input id="taxId" {...form.register("taxId")} />
            <FieldError errors={[errors.taxId]} />
          </Field>
          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="phone">Teléfono</FieldLabel>
            <Input id="phone" type="tel" {...form.register("phone")} />
            <FieldError errors={[errors.phone]} />
          </Field>
        </div>
        <Field data-invalid={!!errors.contact}>
          <FieldLabel htmlFor="contact">Contacto</FieldLabel>
          <Input id="contact" placeholder="Nombre de la persona que atiende" {...form.register("contact")} />
          <FieldError errors={[errors.contact]} />
        </Field>
      </FieldGroup>
      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {supplier ? "Guardar cambios" : "Agregar proveedor"}
          </Button>
          <Link href={SUPPLIERS_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});

export function SupplierStatusButton({ supplier }: { supplier: Supplier }) {
  const router = useRouter();
  const [isWorking, startWorking] = useTransition();
  const change = (active: boolean) =>
    startWorking(async () => {
      const result = await setSupplierActiveAction(supplier.id, active);
      if (!result.ok) return void toast.error(errorMessage(result.error));
      toast.success(active ? `${supplier.name} reactivado` : `${supplier.name} desactivado`);
      router.push(SUPPLIERS_PATH);
    });
  return supplier.isActive ? (
    <Button type="button" variant="outline" disabled={isWorking} onClick={() => change(false)}>
      <ArchiveIcon aria-hidden />
      Desactivar proveedor
    </Button>
  ) : (
    <Button type="button" variant="outline" disabled={isWorking} onClick={() => change(true)}>
      <ArchiveRestoreIcon aria-hidden />
      Reactivar proveedor
    </Button>
  );
}

const EMPTY_LINE = { presentationId: "", lotCode: "", expiresOn: "", quantity: "", unitPrice: "" };

/** "US$ 1.250,00" while typing; empty until the line reads as quantity × price. */
function lineTotalText(quantity: string, unitPrice: string): string {
  try {
    return formatMoney(
      Quantity.parse(quantity.replace(",", "."))
        .times(Money.parse(unitPrice.replace(",", ".")))
        .toDecimalString(),
    );
  } catch {
    return "";
  }
}

/** A purchase received into a warehouse: each lot with its expiry, quantity and dollar price (M9, D57). */
export const PurchaseForm = resetOnLeave(function PurchaseForm({
  suppliers,
  warehouses,
  presentations,
  today,
  currentRate,
}: {
  suppliers: { id: string; name: string }[];
  warehouses: { id: string; name: string }[];
  presentations: StockPresentation[];
  today: string;
  currentRate: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(purchaseSchema),
    defaultValues: {
      supplierId: "",
      warehouseId: warehouses.length === 1 ? warehouses[0]!.id : "",
      purchaseDate: today,
      terms: "credit",
      exchangeRate: currentRate,
      invoiceNumber: "",
      observations: "",
      lines: [EMPTY_LINE],
    } satisfies PurchaseInput,
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { errors } = form.formState;
  const watchedLines = useWatch({ control: form.control, name: "lines" });
  const total = (watchedLines ?? []).reduce((sum, line) => {
    try {
      return sum.add(
        Quantity.parse(line.quantity.replace(",", ".")).times(Money.parse(line.unitPrice.replace(",", "."))),
      );
    } catch {
      return sum;
    }
  }, Money.zero());

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await recordPurchaseAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Compra registrada: el stock entró al almacén");
      router.push(purchasePath(result.data.id));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-5xl flex-col gap-6">
      <FormSection title="Compra">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field data-invalid={!!errors.supplierId} className="sm:col-span-2">
            <FieldLabel htmlFor="supplierId">Proveedor</FieldLabel>
            <NativeSelect id="supplierId" aria-invalid={!!errors.supplierId} {...form.register("supplierId")}>
              <NativeSelectOption value="">Elegir proveedor…</NativeSelectOption>
              {suppliers.map((supplier) => (
                <NativeSelectOption key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.supplierId]} />
          </Field>
          <Field data-invalid={!!errors.purchaseDate}>
            <FieldLabel htmlFor="purchaseDate">Fecha</FieldLabel>
            <Controller
              control={form.control}
              name="purchaseDate"
              render={({ field }) => (
                <DateInput id="purchaseDate" invalid={!!errors.purchaseDate} {...field} />
              )}
            />
            <FieldError errors={[errors.purchaseDate]} />
          </Field>
          <Field data-invalid={!!errors.warehouseId}>
            <FieldLabel htmlFor="warehouseId">Entra a</FieldLabel>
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
          <Field>
            <FieldLabel htmlFor="terms">Pago</FieldLabel>
            <NativeSelect id="terms" {...form.register("terms")}>
              <NativeSelectOption value="credit">Crédito</NativeSelectOption>
              <NativeSelectOption value="cash">Contado</NativeSelectOption>
            </NativeSelect>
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
            <FieldError errors={[errors.exchangeRate]} />
          </Field>
        </div>
        <Field data-invalid={!!errors.invoiceNumber} className="sm:max-w-xs">
          <FieldLabel htmlFor="invoiceNumber">N.º de factura (opcional)</FieldLabel>
          <Input id="invoiceNumber" {...form.register("invoiceNumber")} />
          <FieldError errors={[errors.invoiceNumber]} />
        </Field>
      </FormSection>

      <FormSection title="Productos">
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
                {...form.register(`lines.${index}.presentationId`)}
              >
                <NativeSelectOption value="">Elegir producto…</NativeSelectOption>
                {presentations.map((option) => (
                  <NativeSelectOption key={option.id} value={option.id}>
                    {option.code} · {stockPresentationLabel(option)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Input
                className="w-32"
                placeholder="Lote"
                aria-label="Lote"
                aria-invalid={!!lineErrors?.lotCode}
                {...form.register(`lines.${index}.lotCode`)}
              />
              <Controller
                control={form.control}
                name={`lines.${index}.expiresOn`}
                render={({ field: expiryField }) => (
                  <div className="w-40">
                    <label htmlFor={`expires-${index}`} className="sr-only">
                      Vence
                    </label>
                    <DateInput
                      id={`expires-${index}`}
                      invalid={!!lineErrors?.expiresOn}
                      {...expiryField}
                      value={expiryField.value ?? ""}
                    />
                  </div>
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
              <Input
                className="w-28 text-right"
                inputMode="decimal"
                selectOnFocus
                placeholder="Precio US$"
                aria-label="Precio"
                aria-invalid={!!lineErrors?.unitPrice}
                {...form.register(`lines.${index}.unitPrice`)}
              />
              <span className="ml-auto min-w-20 self-center text-right font-medium tabular-nums">
                {lineTotalText(line?.quantity ?? "", line?.unitPrice ?? "")}
              </span>
              {lines.fields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar producto"
                  onClick={() => lines.remove(index)}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              )}
              <FieldError
                className="w-full"
                errors={[
                  lineErrors?.presentationId ??
                    lineErrors?.lotCode ??
                    lineErrors?.expiresOn ??
                    lineErrors?.quantity ??
                    lineErrors?.unitPrice,
                ]}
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
        <div className="flex justify-end border-t pt-4 text-sm">
          <span className="text-muted-foreground">Total US$</span>
          <span className="ml-3 text-base font-semibold tabular-nums">
            {formatMoney(total.toDecimalString())}
          </span>
        </div>
        <Field data-invalid={!!errors.observations}>
          <FieldLabel htmlFor="observations">Observaciones (opcional)</FieldLabel>
          <Textarea id="observations" {...form.register("observations")} />
          <FieldError errors={[errors.observations]} />
        </Field>
      </FormSection>
      <FieldError errors={[errors.root]} />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          Registrar compra
        </Button>
        <Link href={PURCHASES_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

export const VoidPurchaseForm = resetOnLeave(function VoidPurchaseForm({
  purchaseId,
}: {
  purchaseId: string;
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
      const result = await voidPurchaseAction(purchaseId, values);
      if (!result.ok) {
        if (result.error.code !== "VALIDATION_FAILED") return void toast.error(errorMessage(result.error));
        return applyActionError(form, result.error);
      }
      toast.success("Compra anulada: el stock salió del almacén");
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
          Anular compra
        </Button>
      </div>
    </form>
  );
});
