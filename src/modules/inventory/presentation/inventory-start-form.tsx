"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { inventoryStartSchema, type InventoryStartInput } from "../application/inventory-settings";
import { setInventoryStartAction } from "./stock-actions";

/** "Inventario desde": the day notes start moving stock (D51). */
export const InventoryStartForm = resetOnLeave(function InventoryStartForm({
  startsOn,
  suggested,
}: {
  startsOn: string | null;
  suggested: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(inventoryStartSchema),
    defaultValues: { startsOn: startsOn ?? suggested } satisfies InventoryStartInput,
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await setInventoryStartAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Fecha de inicio del inventario guardada");
      router.refresh();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
      <Field data-invalid={!!errors.startsOn} className="w-44">
        <FieldLabel htmlFor="startsOn">Inventario desde</FieldLabel>
        <Controller
          control={form.control}
          name="startsOn"
          render={({ field }) => <DateInput id="startsOn" invalid={!!errors.startsOn} {...field} />}
        />
      </Field>
      <Button type="submit" variant="outline" disabled={isSaving}>
        {isSaving ? "Guardando…" : "Guardar"}
      </Button>
      <FieldError errors={[errors.startsOn, errors.root]} className="basis-full" />
    </form>
  );
});
