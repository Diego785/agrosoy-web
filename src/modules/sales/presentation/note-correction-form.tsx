"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import { applyActionError } from "@/shared/presentation/form-errors";
import {
  formatMoney,
  formatPrice,
  formatQuantity,
  priceInputValue,
  trimDecimalZeros,
} from "@/shared/presentation/format";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { correctNoteSchema, type CorrectNoteInput } from "../application/note-schemas";
import { correctNoteAction } from "./note-actions";
import { notePath } from "./note-routes";

export type CorrectableLine = {
  id: string;
  presentationId: string;
  label: string;
  /** "litros", "envases"… */
  quantityUnit: string;
  /** "litro", "envase"… */
  priceUnit: string;
  quantity: string;
  unitPrice: string;
  total: string;
};

/** What a line would total with what is typed; its original total until both read as numbers. */
function typedTotal(quantity: string | undefined, price: string | undefined, original: string): Money {
  try {
    return Quantity.parse((quantity ?? "").replace(",", ".")).times(
      UnitPrice.parse((price ?? "").replace(",", ".")),
    );
  } catch {
    return Money.parse(original);
  }
}

/**
 * Correct a confirmed delivery's quantities and prices, and its campaign, with a reason (D60, D69).
 * The note's own campaign comes first in `campaigns`; the select shows only when there are others.
 */
export const NoteCorrectionForm = resetOnLeave(function NoteCorrectionForm({
  noteId,
  campaigns,
  prices,
  lines,
}: {
  noteId: string;
  campaigns: { id: string; label: string }[];
  /** Each campaign's reference price per presentation, in the customer's zone. */
  prices: Record<string, Record<string, string>>;
  lines: CorrectableLine[];
}) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(correctNoteSchema),
    defaultValues: {
      campaignId: "",
      reason: "",
      lines: lines.map((line) => ({
        lineId: line.id,
        quantity: trimDecimalZeros(line.quantity),
        unitPrice: priceInputValue(line.unitPrice),
      })),
    } satisfies CorrectNoteInput,
  });
  const campaignId = useWatch({ control: form.control, name: "campaignId" });

  /** As on the note form: lines still at the old campaign's price take the new one's (D37). */
  function chooseCampaign(id: string) {
    const suggested = (campaign: string, presentationId: string) => {
      const price = prices[campaign || campaigns[0]?.id || ""]?.[presentationId];
      return price ? priceInputValue(price) : null;
    };
    lines.forEach((line, index) => {
      const typed = form.getValues(`lines.${index}.unitPrice`);
      const from = suggested(campaignId ?? "", line.presentationId);
      const to = suggested(id, line.presentationId);
      if (from && to && typed && priceInputValue(typed.replace(",", ".")) === from) {
        form.setValue(`lines.${index}.unitPrice`, to);
      }
    });
  }
  const { errors } = form.formState;
  const watched = useWatch({ control: form.control, name: "lines" });
  const totals = lines.map((line, index) => {
    const typed = watched?.[index];
    const unchanged =
      typed?.quantity === trimDecimalZeros(line.quantity) &&
      typed?.unitPrice === priceInputValue(line.unitPrice);
    // An untouched line keeps the total it came with: the sheet's own (D60).
    return unchanged ? Money.parse(line.total) : typedTotal(typed?.quantity, typed?.unitPrice, line.total);
  });
  const before = Money.sum(lines.map((line) => Money.parse(line.total)));
  const after = Money.sum(totals);

  const submit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await correctNoteAction(noteId, values);
      if (!result.ok) return applyActionError(form, result.error);
      toast.success("Boleta corregida");
      router.push(notePath(noteId));
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-6">
      {campaigns.length > 1 && (
        <Field data-invalid={!!errors.campaignId} className="max-w-sm">
          <FieldLabel htmlFor="campaignId">Campaña</FieldLabel>
          <NativeSelect
            id="campaignId"
            aria-invalid={!!errors.campaignId}
            {...form.register("campaignId", { onChange: (event) => chooseCampaign(event.target.value) })}
          >
            {campaigns.map((campaign, index) => (
              <NativeSelectOption key={campaign.id} value={index === 0 ? "" : campaign.id}>
                Campaña {campaign.label}
                {index === 0 ? " (la que tiene)" : ""}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.campaignId]} />
        </Field>
      )}
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div className="hidden grid-cols-[minmax(0,1fr)_8rem_9rem_7rem] gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:grid">
          <span>Producto</span>
          <span className="text-right">Cantidad</span>
          <span className="text-right">Precio US$</span>
          <span className="text-right">Total US$</span>
        </div>
        {lines.map((line, index) => {
          const lineErrors = errors.lines?.[index];
          return (
            <div
              key={line.id}
              className="grid gap-3 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_8rem_9rem_7rem] sm:items-center"
            >
              <div className="min-w-0">
                <p className="font-medium">{line.label}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Antes: {formatQuantity(line.quantity)} × {formatPrice(line.unitPrice)} ={" "}
                  {formatMoney(line.total)}
                </p>
              </div>
              <Field data-invalid={!!lineErrors?.quantity}>
                <FieldLabel htmlFor={`quantity-${index}`} className="sm:sr-only">
                  Cantidad ({line.quantityUnit})
                </FieldLabel>
                <Input
                  id={`quantity-${index}`}
                  inputMode="decimal"
                  className="text-right"
                  aria-invalid={!!lineErrors?.quantity}
                  {...form.register(`lines.${index}.quantity`)}
                />
              </Field>
              <Field data-invalid={!!lineErrors?.unitPrice}>
                <FieldLabel htmlFor={`price-${index}`} className="sm:sr-only">
                  Precio US$ por {line.priceUnit}
                </FieldLabel>
                <Input
                  id={`price-${index}`}
                  inputMode="decimal"
                  className="text-right"
                  aria-invalid={!!lineErrors?.unitPrice}
                  {...form.register(`lines.${index}.unitPrice`)}
                />
              </Field>
              <p className="text-right font-medium tabular-nums">
                {formatMoney(totals[index]!.toDecimalString())}
              </p>
              <FieldError className="sm:col-span-4" errors={[lineErrors?.quantity, lineErrors?.unitPrice]} />
            </div>
          );
        })}
        <div className="flex flex-wrap items-baseline justify-end gap-x-6 gap-y-1 bg-muted/30 px-4 py-3 text-sm">
          <span className="text-muted-foreground tabular-nums">
            Antes US$ {formatMoney(before.toDecimalString())}
          </span>
          <span className="tabular-nums">
            Queda <span className="text-base font-semibold">US$ {formatMoney(after.toDecimalString())}</span>
          </span>
        </div>
      </div>
      <Field data-invalid={!!errors.reason}>
        <FieldLabel htmlFor="reason">Motivo</FieldLabel>
        <Textarea
          id="reason"
          placeholder="Por ejemplo: el técnico anotó 100 L y eran 200"
          aria-invalid={!!errors.reason}
          {...form.register("reason")}
        />
        <FieldError errors={[errors.reason, errors.root]} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>
          Guardar corrección
        </Button>
        <Link href={notePath(noteId)} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});
