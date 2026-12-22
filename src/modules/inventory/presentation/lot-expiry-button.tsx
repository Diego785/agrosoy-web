"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PencilIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/presentation/ui/alert-dialog";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Textarea } from "@/shared/presentation/ui/textarea";
import type { StockLot } from "../application/inventory-ports";
import { lotExpirySchema, type LotExpiryInput } from "../application/inventory-schemas";
import { correctLotExpiryAction } from "./lot-actions";

/** Corrects the expiry of a lot typed wrong in a count or a purchase (D71). */
export const LotExpiryButton = resetOnLeave(function LotExpiryButton({
  lot,
  product,
}: {
  lot: StockLot;
  product: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const current = { lotId: lot.id, expiresOn: lot.expiresOn ?? "", reason: "" } satisfies LotExpiryInput;
  const form = useForm({ resolver: zodResolver(lotExpirySchema), defaultValues: current });
  const { errors } = form.formState;

  const save = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await correctLotExpiryAction(values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success("Vencimiento corregido");
      router.refresh();
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        // Above the row's link, so the dialog opens instead of the kardex.
        className="relative z-10"
        aria-label={`Corregir vencimiento del lote ${lot.code} de ${product}`}
        onClick={() => {
          form.reset(current);
          setOpen(true);
        }}
      >
        <PencilIcon aria-hidden />
        Corregir vencimiento
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isSaving && setOpen(next)}>
        <AlertDialogContent>
          <form onSubmit={save} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Corregir vencimiento</AlertDialogTitle>
              <AlertDialogDescription>
                {product}, lote {lot.code}. Cambia en todos los almacenes que tienen este lote; las cantidades
                quedan igual.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Field data-invalid={!!errors.expiresOn}>
              <FieldLabel htmlFor="lotExpiresOn">Fecha de vencimiento</FieldLabel>
              <Controller
                control={form.control}
                name="expiresOn"
                render={({ field }) => (
                  <DateInput id="lotExpiresOn" invalid={!!errors.expiresOn} {...field} />
                )}
              />
              <FieldDescription>Déjala vacía si el lote no tiene.</FieldDescription>
              <FieldError errors={[errors.expiresOn]} />
            </Field>
            <Field data-invalid={!!errors.reason}>
              <FieldLabel htmlFor="lotExpiryReason">Motivo</FieldLabel>
              <Textarea
                id="lotExpiryReason"
                placeholder="Por ejemplo: fecha mal anotada en el conteo inicial"
                aria-invalid={!!errors.reason}
                {...form.register("reason")}
              />
              <FieldDescription>Queda en el registro de cambios.</FieldDescription>
              <FieldError errors={[errors.reason ?? errors.root]} />
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
              <AlertDialogAction type="submit" disabled={isSaving}>
                Guardar
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});
