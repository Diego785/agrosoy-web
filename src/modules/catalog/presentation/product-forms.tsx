"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useFieldArray, useForm, type UseFormRegisterReturn } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import type { ProductLineView, ProductView } from "../application/catalog-ports";
import {
  newProductSchema,
  presentationSchema,
  productSchema,
  type NewProductInput,
  type PresentationInput,
} from "../application/catalog-schemas";
import { CONTENT_UNITS, SALE_UNITS, nextPresentationCodes } from "../domain/product";
import {
  addPresentationAction,
  createProductAction,
  setPresentationActiveAction,
  setProductActiveAction,
  updateProductAction,
} from "./catalog-actions";
import { SALE_UNIT_LABELS, UNIT_LABELS, contentLabel } from "./catalog-labels";
import { PRODUCTS_PATH, productPath } from "./catalog-routes";

const EMPTY_PRESENTATION: PresentationInput = { code: "", content: "", unit: "l", saleUnit: "container" };

const presentationWith = (code: string): PresentationInput => ({ ...EMPTY_PRESENTATION, code });

/** The code after the highest one offered or typed, so each new row proposes a free number. */
function followingCode(nextCode: string, typed: string[]): string {
  const numbers = typed.flatMap((code) => (/^\d{1,6}$/.test(code.trim()) ? [Number(code)] : []));
  return nextPresentationCodes(Math.max(Number(nextCode) - 1, ...numbers), 1)[0]!;
}
const DUPLICATE_NAME = { name: "Ya hay un producto con ese nombre." };
const DUPLICATE_CODE = "Ese código ya es de otra presentación.";

/** `nextCode` is the first free code: it is proposed, and can be changed. */
export const NewProductForm = resetOnLeave(function NewProductForm({
  nextCode,
  lines,
}: {
  nextCode: string;
  lines: ProductLineView[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(newProductSchema),
    defaultValues: {
      name: "",
      // Most of what Agrosoil sells; with that line deactivated, whoever creates the product chooses.
      line: lines.some((line) => line.id === "fertilizers") ? "fertilizers" : "",
      presentations: [presentationWith(nextCode)],
    } satisfies NewProductInput,
  });
  const presentations = useFieldArray({ control: form.control, name: "presentations" });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await createProductAction(values);
      if (!result.ok && result.error.field === "code") {
        return form.setError("root", { message: DUPLICATE_CODE });
      }
      if (!result.ok) return applyActionError(form, result.error, DUPLICATE_NAME);
      toast.success("Producto creado");
      router.push(productPath(result.data.id));
    }),
  );

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex max-w-3xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <FieldGroup className="gap-4 p-5">
        <h3 className="text-sm font-semibold">Nombre y línea</h3>
        <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Producto</FieldLabel>
            <Input id="name" autoFocus aria-invalid={!!errors.name} {...form.register("name")} />
            <FieldError errors={[errors.name]} />
          </Field>
          <LineField registration={form.register("line")} lines={lines} error={errors.line?.message} />
        </div>
      </FieldGroup>

      <div className="p-5">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-4 text-sm font-semibold">Presentaciones</legend>
          {presentations.fields.map((field, index) => (
            <div key={field.id} className="flex flex-wrap items-start gap-2">
              <PresentationFields
                code={form.register(`presentations.${index}.code`)}
                content={form.register(`presentations.${index}.content`)}
                unit={form.register(`presentations.${index}.unit`)}
                saleUnit={form.register(`presentations.${index}.saleUnit`)}
                error={
                  errors.presentations?.[index]?.code?.message ??
                  errors.presentations?.[index]?.content?.message
                }
              />
              {presentations.fields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar presentación"
                  onClick={() => presentations.remove(index)}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              )}
            </div>
          ))}
          <FieldError errors={[errors.presentations?.root ?? errors.presentations]} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() =>
              presentations.append(
                presentationWith(
                  followingCode(
                    nextCode,
                    form.getValues("presentations").map((presentation) => presentation.code ?? ""),
                  ),
                ),
              )
            }
          >
            <PlusIcon aria-hidden /> Otra presentación
          </Button>
        </fieldset>
      </div>

      <div className="flex flex-col gap-3 bg-muted/30 px-5 py-4">
        <FieldError errors={[errors.root]} />
        <div className="flex gap-3">
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Guardando…" : "Crear producto"}
          </Button>
          <Link href={PRODUCTS_PATH} className={buttonVariants({ variant: "ghost" })}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
});

export const EditProductForm = resetOnLeave(function EditProductForm({
  product,
  lines,
}: {
  product: ProductView;
  lines: ProductLineView[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(productSchema),
    defaultValues: { name: product.name, line: product.line.id },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await updateProductAction(product.id, values);
      if (!result.ok) return applyActionError(form, result.error, DUPLICATE_NAME);
      toast.success("Producto actualizado");
      router.refresh();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm font-semibold">Nombre y línea</p>
      <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">Producto</FieldLabel>
          <Input id="name" aria-invalid={!!errors.name} {...form.register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <LineField registration={form.register("line")} lines={lines} error={errors.line?.message} />
      </div>
      <FieldError errors={[errors.root]} />
      <Button type="submit" variant="outline" disabled={isSaving} className="self-start">
        {isSaving ? "Guardando…" : "Guardar nombre y línea"}
      </Button>
    </form>
  );
});

/** Starts with the first free code, and moves on to the next one after each presentation added. */
export const AddPresentationForm = resetOnLeave(function AddPresentationForm({
  productId,
  nextCode,
}: {
  productId: string;
  nextCode: string;
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(presentationSchema),
    defaultValues: presentationWith(nextCode),
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await addPresentationAction(productId, values);
      if (!result.ok) {
        return applyActionError(form, result.error, {
          content: "El producto ya tiene esa presentación.",
          code: DUPLICATE_CODE,
        });
      }
      toast.success(`Presentación ${result.data.code} agregada`);
      form.reset(presentationWith(followingCode(nextCode, [result.data.code])));
      router.refresh();
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <p className="text-sm font-semibold">Agregar presentación</p>
      <div className="flex flex-wrap items-start gap-2">
        <PresentationFields
          code={form.register("code")}
          content={form.register("content")}
          unit={form.register("unit")}
          saleUnit={form.register("saleUnit")}
          error={errors.code?.message ?? errors.content?.message}
        />
        <Button type="submit" disabled={isSaving}>
          <PlusIcon aria-hidden />
          {isSaving ? "Agregando…" : "Agregar"}
        </Button>
      </div>
      <FieldError errors={[errors.root]} />
    </form>
  );
});

function LineField({
  registration,
  lines,
  error,
}: {
  registration: UseFormRegisterReturn;
  lines: ProductLineView[];
  error?: string;
}) {
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor="line">Línea</FieldLabel>
      <NativeSelect id="line" aria-invalid={!!error} {...registration}>
        <NativeSelectOption value="" disabled>
          Elige la línea
        </NativeSelectOption>
        {lines.map((line) => (
          <NativeSelectOption key={line.id} value={line.id}>
            {line.isActive ? line.name : `${line.name} (desactivada)`}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

/** Code, content, unit and how the presentation is charged. */
function PresentationFields({
  code,
  content,
  unit,
  saleUnit,
  error,
}: {
  code: UseFormRegisterReturn;
  content: UseFormRegisterReturn;
  unit: UseFormRegisterReturn;
  saleUnit: UseFormRegisterReturn;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <Input
          className="w-28"
          inputMode="numeric"
          selectOnFocus
          placeholder="Código"
          aria-label="Código"
          title="Se propone el siguiente número libre; puedes cambiarlo."
          {...code}
        />
        <Input
          className="w-24"
          inputMode="decimal"
          selectOnFocus
          placeholder="20"
          aria-label="Contenido"
          aria-invalid={!!error}
          {...content}
        />
        <NativeSelect aria-label="Unidad" {...unit}>
          {CONTENT_UNITS.map((option) => (
            <NativeSelectOption key={option} value={option}>
              {UNIT_LABELS[option]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Cómo se cobra" {...saleUnit}>
          {SALE_UNITS.map((option) => (
            <NativeSelectOption key={option} value={option}>
              Precio {SALE_UNIT_LABELS[option]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

export function ProductStatusButton({ product }: { product: Pick<ProductView, "id" | "name" | "isActive"> }) {
  const active = product.isActive;
  return (
    <ConfirmButton
      label={active ? "Desactivar" : "Reactivar"}
      variant={active ? "destructive" : "outline"}
      title={active ? `¿Desactivar ${product.name}?` : `¿Reactivar ${product.name}?`}
      description={
        active
          ? "No se ofrecerá en nuevas boletas ni en los precios. Las boletas que ya lo tienen lo conservan."
          : "Vuelve a ofrecerse en boletas y precios, con sus presentaciones activas."
      }
      confirm={active ? "Desactivar" : "Reactivar"}
      run={() => setProductActiveAction(product.id, !active)}
    />
  );
}

export function PresentationStatusButton({
  productId,
  presentation,
}: {
  productId: string;
  presentation: ProductView["presentations"][number];
}) {
  const active = presentation.isActive;
  const name = `${presentation.code} · ${contentLabel(presentation)}`;
  return (
    <ConfirmButton
      label={active ? "Desactivar" : "Reactivar"}
      title={active ? `¿Desactivar ${name}?` : `¿Reactivar ${name}?`}
      description={
        active
          ? "Esta presentación no se ofrecerá en nuevas boletas ni en los precios. Su código queda reservado."
          : "Vuelve a ofrecerse en boletas y precios."
      }
      confirm={active ? "Desactivar" : "Reactivar"}
      run={() => setPresentationActiveAction(productId, presentation.id, !active)}
    />
  );
}
