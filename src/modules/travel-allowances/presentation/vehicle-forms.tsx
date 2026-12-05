"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import type { Vehicle } from "../application/travel-ports";
import {
  monthlyLimitSchema,
  vehicleSchema,
  type MonthlyLimitInput,
  type VehicleInput,
} from "../application/travel-schemas";
import {
  createVehicleAction,
  setMonthlyLimitAction,
  setVehicleActiveAction,
  updateVehicleAction,
} from "./travel-actions";
import { VEHICLES_PATH } from "./travel-routes";

export const VehicleForm = resetOnLeave(function VehicleForm({
  vehicle,
  people,
}: {
  vehicle?: Vehicle;
  people: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      name: vehicle?.name ?? "",
      personInChargeId: vehicle?.personInCharge?.id ?? "",
    } satisfies VehicleInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = vehicle
        ? await updateVehicleAction(vehicle.id, values)
        : await createVehicleAction(values);
      if (!result.ok) {
        applyActionError(form, result.error, { name: "Ya existe un vehículo con esa placa o nombre." });
        return;
      }
      toast.success(vehicle ? "Vehículo actualizado" : "Vehículo creado");
      router.push(VEHICLES_PATH);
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
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Placa o nombre</FieldLabel>
            <Input id="name" placeholder="2456-KLM" aria-invalid={!!errors.name} {...form.register("name")} />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field data-invalid={!!errors.personInChargeId}>
            <FieldLabel htmlFor="personInChargeId">Encargado</FieldLabel>
            <NativeSelect
              id="personInChargeId"
              aria-invalid={!!errors.personInChargeId}
              {...form.register("personInChargeId")}
            >
              <NativeSelectOption value="">Sin encargado</NativeSelectOption>
              {people.map((person) => (
                <NativeSelectOption key={person.id} value={person.id}>
                  {person.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.personInChargeId]} />
          </Field>
        </div>
        <FieldDescription>
          Su mantenimiento y sus accesorios se suman por mes, los haya pagado el técnico o Agrosoil. El
          encargado lo ve primero al anotar un gasto.
        </FieldDescription>
      </FieldGroup>
      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Guardando…" : vehicle ? "Guardar cambios" : "Crear vehículo"}
          </Button>
          <Link href={VEHICLES_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});

export function VehicleStatusButton({ vehicle }: { vehicle: Pick<Vehicle, "id" | "name" | "isActive"> }) {
  return vehicle.isActive ? (
    <ConfirmButton
      label="Desactivar"
      variant="outline"
      title={`¿Desactivar ${vehicle.name}?`}
      description="Deja de ofrecerse en los gastos. Lo que ya se gastó en él se conserva en los informes."
      confirm="Desactivar"
      run={() => setVehicleActiveAction(vehicle.id, false)}
    />
  ) : (
    <ConfirmButton
      label="Reactivar"
      variant="outline"
      title={`¿Reactivar ${vehicle.name}?`}
      description="Vuelve a ofrecerse en los gastos de vehículo."
      confirm="Reactivar"
      run={() => setVehicleActiveAction(vehicle.id, true)}
    />
  );
}

/** One technician's limit, saved on its own. */
export const MonthlyLimitForm = resetOnLeave(function MonthlyLimitForm({
  technicianId,
  technicianName,
  amount,
  layout,
}: {
  technicianId: string;
  technicianName: string;
  amount: string;
  /** The table and the cards both render it; the ids must differ. */
  layout: "table" | "cards";
}) {
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(monthlyLimitSchema),
    defaultValues: { amount } satisfies MonthlyLimitInput,
  });
  const { errors, isDirty } = form.formState;
  const id = `limit-${layout}-${technicianId}`;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await setMonthlyLimitAction(technicianId, values);
      if (!result.ok) return applyActionError(form, result.error);
      form.reset(values);
      toast.success(`Límite de ${technicianName} guardado`);
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">
          Límite mensual de {technicianName} (Bs)
        </label>
        <Input
          id={id}
          inputMode="decimal"
          className="w-28 text-right tabular-nums"
          aria-invalid={!!errors.amount}
          {...form.register("amount")}
        />
        <Button type="submit" variant="outline" size="sm" disabled={isSaving || !isDirty}>
          {isSaving ? "Guardando…" : "Guardar"}
        </Button>
      </div>
      <FieldError errors={[errors.amount ?? errors.root]} />
    </form>
  );
});
