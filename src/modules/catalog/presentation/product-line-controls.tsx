"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm, type UseFormRegisterReturn } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import type { ProductLineView } from "../application/catalog-ports";
import { productLineSchema } from "../application/catalog-schemas";
import {
  createProductLineAction,
  setProductLineActiveAction,
  updateProductLineAction,
} from "./catalog-actions";
import { ProductLineName } from "./product-list-parts";

const DUPLICATE_NAME = { name: "Ya hay una línea con ese nombre." };

/** One line with its edit and deactivate controls. */
export const ProductLineRow = resetOnLeave(function ProductLineRow({ line }: { line: ProductLineView }) {
  const [isEditing, setIsEditing] = useState(false);
  if (isEditing) return <EditProductLineForm line={line} onDone={() => setIsEditing(false)} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <ProductLineName line={line} />
      <div className="flex shrink-0 gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
          <PencilIcon aria-hidden />
          Editar
        </Button>
        <ConfirmButton
          label={line.isActive ? "Desactivar" : "Reactivar"}
          title={
            line.isActive ? `¿Desactivar la línea «${line.name}»?` : `¿Reactivar la línea «${line.name}»?`
          }
          description={
            line.isActive
              ? "Deja de ofrecerse para productos nuevos. Los que ya la tienen la conservan."
              : "Vuelve a ofrecerse al crear o editar un producto."
          }
          confirm={line.isActive ? "Desactivar" : "Reactivar"}
          run={() => setProductLineActiveAction(line.id, !line.isActive)}
        />
      </div>
    </div>
  );
});

function EditProductLineForm({ line, onDone }: { line: ProductLineView; onDone: () => void }) {
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(productLineSchema),
    defaultValues: { name: line.name, isAgrochemical: line.isAgrochemical },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await updateProductLineAction(line.id, values);
      if (!result.ok) return applyActionError(form, result.error, DUPLICATE_NAME);
      toast.success("Línea actualizada");
      onDone();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Input
          aria-label="Nombre de la línea"
          autoFocus
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
        <Button type="submit" size="sm" disabled={isSaving}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancelar
        </Button>
      </div>
      <AgrochemicalField registration={form.register("isAgrochemical")} />
      <FieldError errors={[errors.name ?? errors.root]} />
    </form>
  );
}

export const CreateProductLineForm = resetOnLeave(function CreateProductLineForm() {
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(productLineSchema),
    defaultValues: { name: "", isAgrochemical: false },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await createProductLineAction(values);
      if (!result.ok) return applyActionError(form, result.error, DUPLICATE_NAME);
      toast.success("Línea agregada");
      form.reset();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field data-invalid={!!errors.name}>
        <FieldLabel htmlFor="line-name" className="font-semibold">
          Nueva línea
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id="line-name"
            placeholder="Por ejemplo: Envases"
            aria-invalid={!!errors.name}
            {...form.register("name")}
          />
          <Button type="submit" disabled={isSaving}>
            <PlusIcon aria-hidden />
            {isSaving ? "Agregando…" : "Agregar"}
          </Button>
        </div>
        <FieldError errors={[errors.name ?? errors.root]} />
      </Field>
      <AgrochemicalField registration={form.register("isAgrochemical")} />
    </form>
  );
});

function AgrochemicalField({ registration }: { registration: UseFormRegisterReturn }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" {...registration} />
      <span>
        Cuenta como agroquímicos
        <span className="block text-xs text-muted-foreground">
          Sus ventas no entran en «Sin agroquímicos» del resumen por técnico.
        </span>
      </span>
    </label>
  );
}
