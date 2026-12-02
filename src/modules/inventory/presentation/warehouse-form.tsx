"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import type { KeeperCandidate, Warehouse } from "../application/inventory-ports";
import { warehouseSchema, type WarehouseInput } from "../application/inventory-schemas";
import { createWarehouseAction, updateWarehouseAction } from "./warehouse-actions";
import { WAREHOUSES_PATH } from "./inventory-routes";

export const WarehouseForm = resetOnLeave(function WarehouseForm({
  warehouse,
  zones,
  keepers,
}: {
  warehouse?: Warehouse;
  zones: { id: string; name: string }[];
  keepers: KeeperCandidate[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(warehouseSchema),
    defaultValues: {
      name: warehouse?.name ?? "",
      zoneId: warehouse?.zone?.id ?? "",
      keeperId: warehouse?.keeper?.id ?? "",
    } satisfies WarehouseInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = warehouse
        ? await updateWarehouseAction(warehouse.id, values)
        : await createWarehouseAction(values);
      if (!result.ok) {
        applyActionError(form, result.error, { name: "Ya existe un almacén con ese nombre." });
        return;
      }
      toast.success(warehouse ? "Almacén actualizado" : "Almacén creado");
      router.push(WAREHOUSES_PATH);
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
          <FieldLabel htmlFor="name">Nombre</FieldLabel>
          <Input
            id="name"
            placeholder="Cuatro Cañadas"
            aria-invalid={!!errors.name}
            {...form.register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.zoneId}>
            <FieldLabel htmlFor="zoneId">Zona</FieldLabel>
            <NativeSelect id="zoneId" aria-invalid={!!errors.zoneId} {...form.register("zoneId")}>
              <NativeSelectOption value="">Sin zona</NativeSelectOption>
              {zones.map((zone) => (
                <NativeSelectOption key={zone.id} value={zone.id}>
                  {zone.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.zoneId]} />
          </Field>
          <Field data-invalid={!!errors.keeperId}>
            <FieldLabel htmlFor="keeperId">Encargado</FieldLabel>
            <NativeSelect id="keeperId" aria-invalid={!!errors.keeperId} {...form.register("keeperId")}>
              <NativeSelectOption value="">Sin encargado</NativeSelectOption>
              {keepers.map((keeper) => (
                <NativeSelectOption key={keeper.id} value={keeper.id}>
                  {keeper.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.keeperId]} />
          </Field>
        </div>
        <FieldDescription>
          El encargado responde por el stock del almacén: recibe sus traspasos, confirma los retiros y lo
          cuenta. Puede ser un encargado de almacén o un técnico.
        </FieldDescription>
      </FieldGroup>
      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Guardando…" : warehouse ? "Guardar cambios" : "Crear almacén"}
          </Button>
          <Link href={WAREHOUSES_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});
