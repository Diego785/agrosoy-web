"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import type { VehicleCost } from "../application/travel-ports";
import { vehicleCostSchema, type VehicleCostInput } from "../application/travel-schemas";
import { VEHICLE_COST_CATEGORIES } from "../domain/expense-report";
import { recordVehicleCostAction, removeVehicleCostAction, updateVehicleCostAction } from "./travel-actions";
import { CATEGORY_LABELS } from "./travel-labels";
import { VEHICLE_COSTS_PATH } from "./travel-routes";

/** A cost Agrosoil paid for a vehicle, outside anyone's allowance report. */
export const VehicleCostForm = resetOnLeave(function VehicleCostForm({
  cost,
  vehicles,
  today,
}: {
  cost?: VehicleCost;
  vehicles: { id: string; name: string }[];
  today: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(vehicleCostSchema),
    defaultValues: {
      costDate: cost?.costDate ?? today,
      category: cost?.category ?? "vehicle_repairs",
      vehicleId: cost?.vehicle.id ?? (vehicles.length === 1 ? vehicles[0]!.id : ""),
      amount: cost?.amount ?? "",
      controlCode: cost?.controlCode ?? "",
      description: cost?.description ?? "",
    } satisfies VehicleCostInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = cost
        ? await updateVehicleCostAction(cost.id, values)
        : await recordVehicleCostAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success(cost ? "Gasto actualizado" : "Gasto registrado");
      router.push(VEHICLE_COSTS_PATH);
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
          <Field data-invalid={!!errors.costDate}>
            <FieldLabel htmlFor="costDate">Fecha</FieldLabel>
            <Controller
              control={form.control}
              name="costDate"
              render={({ field }) => <DateInput id="costDate" invalid={!!errors.costDate} {...field} />}
            />
            <FieldError errors={[errors.costDate]} />
          </Field>
          <Field data-invalid={!!errors.category}>
            <FieldLabel htmlFor="category">Tipo</FieldLabel>
            <NativeSelect id="category" aria-invalid={!!errors.category} {...form.register("category")}>
              {VEHICLE_COST_CATEGORIES.map((category) => (
                <NativeSelectOption key={category} value={category}>
                  {CATEGORY_LABELS[category]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.category]} />
          </Field>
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
          <Field data-invalid={!!errors.amount}>
            <FieldLabel htmlFor="amount">Monto (Bs)</FieldLabel>
            <Input
              id="amount"
              inputMode="decimal"
              selectOnFocus
              aria-invalid={!!errors.amount}
              {...form.register("amount")}
            />
            <FieldError errors={[errors.amount]} />
          </Field>
          <Field data-invalid={!!errors.controlCode}>
            <FieldLabel htmlFor="controlCode">N° de factura o recibo</FieldLabel>
            <Input id="controlCode" aria-invalid={!!errors.controlCode} {...form.register("controlCode")} />
            <FieldError errors={[errors.controlCode]} />
          </Field>
          <Field data-invalid={!!errors.description}>
            <FieldLabel htmlFor="description">Observación</FieldLabel>
            <Input
              id="description"
              placeholder="Cambio de aceite, llantas…"
              aria-invalid={!!errors.description}
              {...form.register("description")}
            />
            <FieldError errors={[errors.description]} />
          </Field>
        </div>
        <FieldDescription>
          Lo que Agrosoil pagó directamente, sin pasar por el viático de nadie. Se suma al costo del vehículo
          en el reporte 15. La foto de la factura se sube desde la lista.
        </FieldDescription>
      </FieldGroup>
      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Guardando…" : cost ? "Guardar cambios" : "Registrar gasto"}
          </Button>
          <Link href={VEHICLE_COSTS_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});

export function RemoveVehicleCostButton({ costId, label }: { costId: string; label: string }) {
  return (
    <ConfirmButton
      label="Quitar"
      title={`¿Quitar ${label}?`}
      description="Deja de sumarse al costo del vehículo. El historial de cambios conserva lo que era."
      confirm="Quitar"
      variant="ghost"
      run={() => removeVehicleCostAction(costId)}
    />
  );
}
