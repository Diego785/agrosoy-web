"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { errorMessage } from "@/shared/presentation/error-messages";
import { applyActionError } from "@/shared/presentation/form-errors";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import type { StockPresentation } from "../application/inventory-ports";
import { stockMinimumSchema, type StockMinimumInput } from "../application/inventory-schemas";
import { setStockMinimumAction } from "./minimum-actions";
import { stockPresentationLabel } from "./stock-labels";

/** Sets a product's minimum in the warehouse; a product that already has one gets the new figure. */
export const StockMinimumForm = resetOnLeave(function StockMinimumForm({
  warehouseId,
  presentations,
}: {
  warehouseId: string;
  presentations: StockPresentation[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(stockMinimumSchema),
    defaultValues: { warehouseId, presentationId: "", minimum: "" } satisfies StockMinimumInput,
  });
  const { errors } = form.formState;
  const presentationId = useWatch({ control: form.control, name: "presentationId" });
  const presentation = presentations.find((option) => option.id === presentationId);
  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await setStockMinimumAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success(values.minimum === "" ? "Stock mínimo quitado" : "Stock mínimo guardado");
      form.reset({ warehouseId, presentationId: "", minimum: "" });
      router.refresh();
    }),
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
      <Field data-invalid={!!errors.presentationId} className="min-w-56 flex-1">
        <FieldLabel htmlFor="minimum-presentation">Producto</FieldLabel>
        <NativeSelect
          id="minimum-presentation"
          aria-invalid={!!errors.presentationId}
          {...form.register("presentationId")}
        >
          <NativeSelectOption value="">Elegir producto…</NativeSelectOption>
          {presentations.map((option) => (
            <NativeSelectOption key={option.id} value={option.id}>
              {option.code} · {stockPresentationLabel(option)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field data-invalid={!!errors.minimum} className="w-36">
        <FieldLabel htmlFor="minimum-quantity">
          Mínimo{presentation ? ` (${quantityUnitLabel(presentation)})` : ""}
        </FieldLabel>
        <Input
          id="minimum-quantity"
          inputMode="decimal"
          className="text-right"
          aria-invalid={!!errors.minimum}
          {...form.register("minimum")}
        />
      </Field>
      <Button type="submit" disabled={isSaving}>
        Guardar
      </Button>
      <FieldError className="w-full" errors={[errors.presentationId, errors.minimum, errors.root]} />
    </form>
  );
});

export function RemoveMinimumButton({
  warehouseId,
  presentationId,
  label,
}: {
  warehouseId: string;
  presentationId: string;
  label: string;
}) {
  const router = useRouter();
  const [isWorking, startWorking] = useTransition();
  const remove = () =>
    startWorking(async () => {
      const result = await setStockMinimumAction({ warehouseId, presentationId, minimum: "" });
      if (!result.ok) return void toast.error(errorMessage(result.error));
      toast.success("Stock mínimo quitado");
      router.refresh();
    });
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={isWorking}
      aria-label={`Quitar el mínimo de ${label}`}
      onClick={remove}
    >
      <XIcon aria-hidden />
    </Button>
  );
}
