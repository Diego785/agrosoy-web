"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Controller, useFieldArray, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { noteCampaigns } from "@/modules/campaigns/domain/campaign";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { measureDelivered, measureOf } from "@/modules/catalog/domain/product";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { presentationLabel, quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import { DateInput } from "@/shared/presentation/date-input";
import { applyActionError } from "@/shared/presentation/form-errors";
import { formatMoney, formatQuantity, trimDecimalZeros } from "@/shared/presentation/format";
import { FormSection } from "@/shared/presentation/form-section";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import { Button, buttonVariants } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/presentation/ui/field";
import { Input } from "@/shared/presentation/ui/input";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { draftNoteSchema, type DraftNoteInput, type NoteLineInput } from "../application/note-schemas";
import { lineTotal } from "../domain/delivery-note";
import { createDraftNoteAction, updateDraftNoteAction } from "./note-actions";
import type { NoteFormOptions } from "./note-form-options";
import { NOTES_PATH, notePath } from "./note-routes";

/** "Cargo o parentesco" when the customer receives in person. */
const CUSTOMER_RELATIONSHIP = "Titular";

const EMPTY_LINE: NoteLineInput = {
  presentationId: "",
  quantity: "",
  unitPrice: "",
  freeOfCharge: "",
  lotId: "",
};

/** The "Sale de" value for the technician's withdrawals; any other value is a warehouse id. */
const FROM_TECHNICIAN = "technician";

type Props = {
  options: NoteFormOptions;
  today: string;
  /** Present when editing a draft. */
  draft?: { id: string; values: DraftNoteInput };
};

export const NoteForm = resetOnLeave(function NoteForm({ options, today, draft }: Props) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const form = useForm({
    resolver: zodResolver(draftNoteSchema),
    defaultValues:
      draft?.values ??
      ({
        noteDate: today,
        campaignId: "",
        customerId: "",
        propertyId: "",
        technicianId: "",
        paymentTerms: "credit",
        exchangeRate: options.currentRate ? trimDecimalZeros(options.currentRate) : "",
        rateAtPayment: false,
        receiverName: "",
        receiverDocumentId: "",
        receiverRelationship: "",
        handedOverById: "",
        carrierName: "",
        carrierVehicle: "",
        carrierDocumentId: "",
        observations: "",
        taxInvoiceNumber: "",
        // The only warehouse is where the product comes from unless another is chosen (D54).
        warehouseId: options.inventory.warehouses.length === 1 ? options.inventory.warehouses[0]!.id : "",
        fromTechnician: false,
        lines: [EMPTY_LINE],
      } satisfies DraftNoteInput),
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { errors } = form.formState;
  const [
    noteDate,
    campaignId,
    customerId,
    exchangeRate,
    paymentTerms,
    rateAtPayment,
    watchedLines,
    warehouseId,
    fromTechnician,
    technicianId,
  ] = useWatch({
    control: form.control,
    name: [
      "noteDate",
      "campaignId",
      "customerId",
      "exchangeRate",
      "paymentTerms",
      "rateAtPayment",
      "lines",
      "warehouseId",
      "fromTechnician",
      "technicianId",
    ],
  });

  // Stock moves once inventory runs, for notes dated from its start (D51, D54).
  const { inventory } = options;
  const takesStock = inventory.startsOn !== null && (noteDate ?? "") >= inventory.startsOn;
  const stockAt = fromTechnician ? (technicianId ? `technician:${technicianId}` : "") : (warehouseId ?? "");
  /** The lots of a product where the product comes from, the soonest to expire first. */
  function lotsOf(presentationId: string, at = stockAt) {
    return inventory.lots.filter((row) => row.at === at && row.presentationId === presentationId);
  }
  /** The first lot left when the product or its place changes; a lot still there stays. */
  function suggestLots(at: string) {
    form.getValues("lines").forEach((line, index) => {
      const choices = lotsOf(line.presentationId, at);
      if (!choices.some((row) => row.lot.id === line.lotId)) {
        form.setValue(`lines.${index}.lotId`, choices[0]?.lot.id ?? "");
      }
    });
  }

  /** "Sale de": a warehouse, whose keeper hands the product over (D26), or the technician's withdrawals. */
  function chooseSource(value: string) {
    const fromWithdrawals = value === FROM_TECHNICIAN;
    form.setValue("fromTechnician", fromWithdrawals);
    form.setValue("warehouseId", fromWithdrawals ? "" : value);
    const keeperId = inventory.warehouses.find((warehouse) => warehouse.id === value)?.keeperId;
    const handedOver = form.getValues("handedOverById");
    if (keeperId && (!handedOver || handedOver === form.getValues("technicianId"))) {
      form.setValue("handedOverById", keeperId);
    }
    const technician = form.getValues("technicianId");
    suggestLots(fromWithdrawals ? (technician ? `technician:${technician}` : "") : value);
  }

  const customer = options.customers.find((option) => option.id === customerId);
  // The date's campaign, or an open one right before or after it if chosen: zones change season on
  // different days (D37).
  const campaignChoices = noteCampaigns(options.allCampaigns, noteDate ?? "").filter(
    (choice) => choice.status === "open",
  );
  const campaign = campaignChoices.find((choice) => choice.id === campaignId) ?? campaignChoices[0];
  const presentationsById = new Map(
    options.presentations.map((presentation) => [presentation.id, presentation]),
  );

  function suggestedPrice(presentationId: string, from = campaign): string {
    if (!from) return "";
    const byZone = options.prices[from.id] ?? {};
    return byZone[customer?.zoneId ?? ""]?.[presentationId] ?? byZone[""]?.[presentationId] ?? "";
  }

  /** Lines still at the old campaign's price take the new one's; a price typed by hand stays. */
  function chooseCampaign(id: string) {
    const chosen = campaignChoices.find((choice) => choice.id === id) ?? campaignChoices[0];
    form.getValues("lines").forEach((line, index) => {
      if (line.presentationId && line.unitPrice === suggestedPrice(line.presentationId)) {
        form.setValue(`lines.${index}.unitPrice`, suggestedPrice(line.presentationId, chosen));
      }
    });
  }

  /** The customer's fixed rate or, without one, the rate in force set in Cobros (D36). */
  function suggestedRate(chosen: typeof customer): string {
    const rate = chosen?.fixedExchangeRate ?? options.currentRate;
    return rate ? trimDecimalZeros(rate) : "";
  }

  /** Blocks the rate until the customer pays, or gives the suggested one back (D35). */
  function leaveRateForPayment(leave: boolean) {
    form.setValue("rateAtPayment", leave);
    form.setValue("exchangeRate", leave ? "" : suggestedRate(customer));
    form.clearErrors("exchangeRate");
  }

  function chooseCustomer(id: string) {
    const chosen = options.customers.find((option) => option.id === id);
    form.setValue("propertyId", "");
    chooseTechnician(chosen?.technicianId ?? "");
    // Cash or credit as the customer usually buys (D48); the note can still change it.
    if (chosen?.usualPaymentTerms) form.setValue("paymentTerms", chosen.usualPaymentTerms);
    // Each customer starts from their own agreement, so nothing carries over from the previous one.
    form.setValue("rateAtPayment", false);
    form.setValue("exchangeRate", suggestedRate(chosen));
    // The customer receives unless someone else comes: their data is filled in, and stays editable.
    form.setValue("receiverName", chosen?.name ?? "");
    form.setValue("receiverDocumentId", chosen?.identityCard ?? chosen?.taxId ?? "");
    form.setValue("receiverRelationship", chosen ? CUSTOMER_RELATIONSHIP : "");
  }

  /**
   * Who hands the product over unless someone else was chosen (D26): the keeper of the warehouse it
   * comes from, or the technician.
   */
  function chooseTechnician(technicianId: string) {
    const handedOver = form.getValues("handedOverById");
    const keeperId = form.getValues("fromTechnician")
      ? null
      : (inventory.warehouses.find((warehouse) => warehouse.id === form.getValues("warehouseId"))?.keeperId ??
        null);
    if (!handedOver || handedOver === form.getValues("technicianId") || handedOver === keeperId) {
      form.setValue("handedOverById", takesStock && keeperId ? keeperId : technicianId);
    }
    form.setValue("technicianId", technicianId);
    if (form.getValues("fromTechnician")) suggestLots(technicianId ? `technician:${technicianId}` : "");
  }

  function chooseReceiver(receiverId: string) {
    const receiver = customer?.receivers.find((option) => option.id === receiverId);
    if (!receiver) return;
    form.setValue("receiverName", receiver.name);
    form.setValue("receiverDocumentId", receiver.documentId ?? "");
    form.setValue("receiverRelationship", receiver.relationship);
  }

  const submit = form.handleSubmit((input) =>
    startSaving(async () => {
      // A campaign chosen for an earlier date no longer applies: the new date's own is shown.
      const values = { ...input, campaignId: campaign && campaign !== campaignChoices[0] ? campaign.id : "" };
      if (draft) {
        const result = await updateDraftNoteAction(draft.id, values);
        if (!result.ok) return applyActionError(form, result.error);
        toast.success("Borrador guardado");
        router.push(notePath(draft.id));
      } else {
        const result = await createDraftNoteAction(values);
        if (!result.ok) return applyActionError(form, result.error);
        toast.success("Borrador guardado");
        router.push(notePath(result.data.id));
      }
    }),
  );

  const totals = noteTotals(watchedLines ?? [], presentationsById, exchangeRate ?? "");

  return (
    <form onSubmit={submit} noValidate className="flex max-w-5xl flex-col gap-6">
      <FieldGroup className="gap-6">
        <FormSection title="Datos de la boleta">
          <div className="grid gap-5 sm:grid-cols-3">
            <Field data-invalid={!!errors.noteDate}>
              <FieldLabel htmlFor="noteDate">Fecha</FieldLabel>
              <Controller
                control={form.control}
                name="noteDate"
                render={({ field }) => <DateInput id="noteDate" invalid={!!errors.noteDate} {...field} />}
              />
              {campaignChoices.length > 1 ? (
                <NativeSelect
                  size="sm"
                  aria-label="Campaña"
                  aria-invalid={!!errors.campaignId}
                  {...form.register("campaignId", {
                    onChange: (event) => chooseCampaign(event.target.value),
                  })}
                >
                  {campaignChoices.map((choice, index) => (
                    <NativeSelectOption key={choice.id} value={index === 0 ? "" : choice.id}>
                      Campaña {campaignLabel(choice)}
                      {index === 0 ? " (por la fecha)" : ""}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {campaign ? `Campaña ${campaignLabel(campaign)}` : "Sin campaña abierta para esta fecha"}
                </span>
              )}
              <FieldError errors={[errors.noteDate, errors.campaignId]} />
            </Field>
            <Field data-invalid={!!errors.customerId} className="sm:col-span-2">
              <FieldLabel htmlFor="customerId">Cliente</FieldLabel>
              <NativeSelect
                id="customerId"
                aria-invalid={!!errors.customerId}
                {...form.register("customerId", { onChange: (event) => chooseCustomer(event.target.value) })}
              >
                <NativeSelectOption value="">Elegir cliente…</NativeSelectOption>
                {options.customers.map((option) => (
                  <NativeSelectOption key={option.id} value={option.id}>
                    {formatCustomerCode(option.code)} · {option.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.customerId]} />
            </Field>
            <Field data-invalid={!!errors.propertyId}>
              <FieldLabel htmlFor="propertyId">Propiedad</FieldLabel>
              <NativeSelect
                id="propertyId"
                disabled={!customer?.properties.length}
                {...form.register("propertyId")}
              >
                <NativeSelectOption value="">
                  {customer?.properties.length ? "Sin especificar" : "El cliente no tiene propiedades"}
                </NativeSelectOption>
                {customer?.properties.map((property) => (
                  <NativeSelectOption key={property.id} value={property.id}>
                    {property.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.propertyId]} />
            </Field>
            <Field data-invalid={!!errors.technicianId}>
              <FieldLabel htmlFor="technicianId">Técnico de venta</FieldLabel>
              <NativeSelect
                id="technicianId"
                {...form.register("technicianId")}
                onChange={(event) => chooseTechnician(event.target.value)}
              >
                <NativeSelectOption value="">Sin técnico</NativeSelectOption>
                {options.technicians.map((technician) => (
                  <NativeSelectOption key={technician.id} value={technician.id}>
                    {technician.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.technicianId]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="paymentTerms">Pago</FieldLabel>
              <NativeSelect
                id="paymentTerms"
                {...form.register("paymentTerms", {
                  // A cash note is paid on the spot, so it can't leave its rate for later.
                  onChange: (event) => {
                    if (event.target.value === "cash" && rateAtPayment) leaveRateForPayment(false);
                  },
                })}
              >
                <NativeSelectOption value="credit">Crédito</NativeSelectOption>
                <NativeSelectOption value="cash">Contado</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field data-invalid={!!errors.exchangeRate}>
              <FieldLabel htmlFor="exchangeRate">Tipo de cambio (Bs por US$)</FieldLabel>
              <Input
                id="exchangeRate"
                inputMode="decimal"
                placeholder={rateAtPayment ? "Se define al cobrar" : "12.00"}
                selectOnFocus
                disabled={!!rateAtPayment}
                aria-invalid={!!errors.exchangeRate}
                {...form.register("exchangeRate")}
              />
              {paymentTerms !== "cash" && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    {...form.register("rateAtPayment", {
                      onChange: (event) => leaveRateForPayment(event.target.checked),
                    })}
                  />
                  Se define al cobrar
                </label>
              )}
              <FieldError errors={[errors.exchangeRate]} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Productos">
          {takesStock && (
            <Field data-invalid={!!errors.warehouseId} className="sm:max-w-sm">
              <FieldLabel htmlFor="stockSource">Sale de</FieldLabel>
              <NativeSelect
                id="stockSource"
                value={fromTechnician ? FROM_TECHNICIAN : (warehouseId ?? "")}
                aria-invalid={!!errors.warehouseId}
                onChange={(event) => chooseSource(event.target.value)}
              >
                <NativeSelectOption value="">Elegir almacén…</NativeSelectOption>
                {inventory.warehouses.map((warehouse) => (
                  <NativeSelectOption key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={FROM_TECHNICIAN}>Lo que retiró el técnico</NativeSelectOption>
              </NativeSelect>
              <FieldError errors={[errors.warehouseId]} />
            </Field>
          )}
          {lines.fields.map((field, index) => {
            const line = watchedLines?.[index];
            const presentation = line ? presentationsById.get(line.presentationId) : undefined;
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
                  {...form.register(`lines.${index}.presentationId`, {
                    onChange: (event) => {
                      form.setValue(`lines.${index}.unitPrice`, suggestedPrice(event.target.value));
                      form.setValue(`lines.${index}.lotId`, lotsOf(event.target.value)[0]?.lot.id ?? "");
                    },
                  })}
                >
                  <NativeSelectOption value="">Elegir producto…</NativeSelectOption>
                  {options.presentations.map((option) => (
                    <NativeSelectOption key={option.id} value={option.id}>
                      {presentationLabel(option.productName, option)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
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
                {/* On a free line the price is its commercial value: shown, never charged (D41). */}
                <Input
                  className="w-28 text-right"
                  inputMode="decimal"
                  selectOnFocus
                  placeholder={line?.freeOfCharge ? "Valor US$" : "Precio US$"}
                  aria-label={line?.freeOfCharge ? "Valor comercial" : "Precio"}
                  title={line?.freeOfCharge ? "Valor comercial: no se cobra" : undefined}
                  aria-invalid={!!lineErrors?.unitPrice}
                  {...form.register(`lines.${index}.unitPrice`)}
                />
                {takesStock && (
                  // Controlled: a lot suggested with the product is set before its options render.
                  <Controller
                    control={form.control}
                    name={`lines.${index}.lotId`}
                    render={({ field: lotField }) => (
                      <NativeSelect
                        className="min-w-44"
                        aria-label="Lote"
                        aria-invalid={!!lineErrors?.lotId}
                        disabled={!line?.presentationId}
                        name={lotField.name}
                        value={lotField.value ?? ""}
                        onChange={lotField.onChange}
                        onBlur={lotField.onBlur}
                      >
                        <NativeSelectOption value="">
                          {line?.presentationId && lotsOf(line.presentationId).length === 0
                            ? "Sin stock aquí"
                            : "Lote…"}
                        </NativeSelectOption>
                        {line?.presentationId &&
                          lotsOf(line.presentationId).map((row) => (
                            <NativeSelectOption key={row.lot.id} value={row.lot.id}>
                              {lotOptionLabel(row, today)}
                            </NativeSelectOption>
                          ))}
                      </NativeSelect>
                    )}
                  />
                )}
                <NativeSelect aria-label="Sin costo" {...form.register(`lines.${index}.freeOfCharge`)}>
                  <NativeSelectOption value="">Con precio</NativeSelectOption>
                  <NativeSelectOption value="bonus">Bonificación</NativeSelectOption>
                  <NativeSelectOption value="sample">Muestra</NativeSelectOption>
                </NativeSelect>
                <span className="ml-auto min-w-20 self-center text-right font-medium tabular-nums">
                  {formatMoney(totalOf(line))}
                  {line?.freeOfCharge && (
                    <span className="block text-xs font-normal text-muted-foreground">sin costo</span>
                  )}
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
                      lineErrors?.quantity ??
                      lineErrors?.unitPrice ??
                      lineErrors?.lotId,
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
          <dl className="flex flex-wrap items-baseline justify-end gap-x-8 gap-y-2 border-t pt-4 text-sm">
            {totals.liters && <Total label="Litros" value={totals.liters} />}
            {totals.kilos && <Total label="Kilos" value={totals.kilos} />}
            {totals.bob && <Total label="Equivale a Bs" value={totals.bob} />}
            <Total label="Total US$" value={totals.usd} emphasis />
          </dl>
        </FormSection>

        <ReceiverFields form={form} customer={customer} onChoose={chooseReceiver} />

        <FormSection title="Entrega y transporte">
          <div className="grid gap-8 lg:grid-cols-[1fr_2fr]">
            <Field data-invalid={!!errors.handedOverById}>
              <FieldLabel htmlFor="handedOverById">Entrega (Agrosoil)</FieldLabel>
              <NativeSelect id="handedOverById" {...form.register("handedOverById")}>
                <NativeSelectOption value="">Sin especificar</NativeSelectOption>
                {options.staff.map((person) => (
                  <NativeSelectOption key={person.id} value={person.id}>
                    {person.position ? `${person.name} · ${person.position}` : person.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.handedOverById]} />
            </Field>
            <fieldset className="flex min-w-0 flex-col gap-3">
              <legend className="mb-2 text-sm font-medium text-muted-foreground">
                Transporte (opcional)
              </legend>
              <div className="grid gap-5 sm:grid-cols-3">
                <Field data-invalid={!!errors.carrierName}>
                  <FieldLabel htmlFor="carrierName">Empresa o transportista</FieldLabel>
                  <Input id="carrierName" {...form.register("carrierName")} />
                  <FieldError errors={[errors.carrierName]} />
                </Field>
                <Field data-invalid={!!errors.carrierVehicle}>
                  <FieldLabel htmlFor="carrierVehicle">Vehículo o placa</FieldLabel>
                  <Input id="carrierVehicle" {...form.register("carrierVehicle")} />
                  <FieldError errors={[errors.carrierVehicle]} />
                </Field>
                <Field data-invalid={!!errors.carrierDocumentId}>
                  <FieldLabel htmlFor="carrierDocumentId">CI del conductor</FieldLabel>
                  <Input id="carrierDocumentId" {...form.register("carrierDocumentId")} />
                  <FieldError errors={[errors.carrierDocumentId]} />
                </Field>
              </div>
            </fieldset>
          </div>
        </FormSection>

        <FormSection title="Otros datos">
          <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
            <Field data-invalid={!!errors.observations}>
              <FieldLabel htmlFor="observations">Observaciones</FieldLabel>
              <Textarea id="observations" rows={2} {...form.register("observations")} />
              <FieldError errors={[errors.observations]} />
            </Field>
            <Field data-invalid={!!errors.taxInvoiceNumber}>
              <FieldLabel htmlFor="taxInvoiceNumber">N.º de factura SIN (opcional)</FieldLabel>
              <Input id="taxInvoiceNumber" {...form.register("taxInvoiceNumber")} />
              <FieldError errors={[errors.taxInvoiceNumber]} />
            </Field>
          </div>
        </FormSection>
      </FieldGroup>

      <FieldError errors={[errors.root]} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Guardando…" : "Guardar borrador"}
        </Button>
        <Link href={draft ? notePath(draft.id) : NOTES_PATH} className={buttonVariants({ variant: "ghost" })}>
          Cancelar
        </Link>
      </div>
    </form>
  );
});

function ReceiverFields({
  form,
  customer,
  onChoose,
}: {
  form: UseFormReturn<DraftNoteInput>;
  customer: NoteFormOptions["customers"][number] | undefined;
  onChoose: (receiverId: string) => void;
}) {
  const { errors } = form.formState;
  return (
    <FormSection title="Quién recibe">
      {!!customer?.receivers.length && (
        <NativeSelect
          key={customer.id}
          className="max-w-sm"
          defaultValue=""
          onChange={(event) => onChoose(event.target.value)}
          aria-label="Persona autorizada"
        >
          <NativeSelectOption value="">Elegir persona autorizada…</NativeSelectOption>
          {customer.receivers.map((receiver) => (
            <NativeSelectOption key={receiver.id} value={receiver.id}>
              {receiver.name} ({receiver.relationship})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      <div className="grid gap-5 sm:grid-cols-3">
        <Field data-invalid={!!errors.receiverName}>
          <FieldLabel htmlFor="receiverName">Nombre</FieldLabel>
          <Input id="receiverName" aria-invalid={!!errors.receiverName} {...form.register("receiverName")} />
          <FieldError errors={[errors.receiverName]} />
        </Field>
        <Field data-invalid={!!errors.receiverDocumentId}>
          <FieldLabel htmlFor="receiverDocumentId">CI</FieldLabel>
          <Input id="receiverDocumentId" {...form.register("receiverDocumentId")} />
          <FieldError errors={[errors.receiverDocumentId]} />
        </Field>
        <Field data-invalid={!!errors.receiverRelationship}>
          <FieldLabel htmlFor="receiverRelationship">Cargo o parentesco</FieldLabel>
          <Input
            id="receiverRelationship"
            placeholder="Titular, hijo, encargado…"
            {...form.register("receiverRelationship")}
          />
          <FieldError errors={[errors.receiverRelationship]} />
        </Field>
      </div>
    </FormSection>
  );
}

/** A white card holding one group of the form's fields under a small title. */
function Total({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`font-semibold tabular-nums ${emphasis ? "text-xl tracking-tight" : ""}`}>{value}</dd>
    </div>
  );
}

/** Line total while typing; invalid input counts as zero until the form is fixed. */
function totalOf(line: NoteLineInput | undefined): string {
  return lineMoney(line).toDecimalString();
}

function lineMoney(line: NoteLineInput | undefined): Money {
  try {
    if (!line?.quantity) return Money.zero();
    return lineTotal({
      quantity: Quantity.parse(line.quantity.replace(",", ".")),
      unitPrice: line.unitPrice ? UnitPrice.parse(line.unitPrice.replace(",", ".")) : UnitPrice.zero(),
      freeOfCharge: line.freeOfCharge || null,
    });
  } catch {
    return Money.zero();
  }
}

function noteTotals(
  lines: NoteLineInput[],
  presentations: Map<string, NoteFormOptions["presentations"][number]>,
  rate: string,
) {
  const usd = Money.sum(lines.map(lineMoney));
  let liters = Quantity.zero();
  let kilos = Quantity.zero();
  for (const line of lines) {
    const presentation = presentations.get(line.presentationId);
    if (!presentation || !line.quantity) continue;
    try {
      const measure = measureDelivered(
        {
          content: Quantity.parse(presentation.content),
          unit: presentation.unit,
          saleUnit: presentation.saleUnit,
        },
        Quantity.parse(line.quantity.replace(",", ".")),
      );
      const measureUnit = measureOf(presentation.unit);
      if (measureUnit === "l") liters = liters.add(measure);
      else if (measureUnit === "kg") kilos = kilos.add(measure);
    } catch {
      // Ignored until the quantity is valid.
    }
  }
  let bob: string | null = null;
  try {
    if (rate) bob = formatMoney(ExchangeRate.parse(rate.replace(",", ".")).toBob(usd).toDecimalString());
  } catch {
    // Not a rate yet: nothing to show until it is.
  }
  return {
    usd: formatMoney(usd.toDecimalString()),
    bob,
    liters: liters.isZero() ? null : formatQuantity(liters.toDecimalString()),
    kilos: kilos.isZero() ? null : formatQuantity(kilos.toDecimalString()),
  };
}

/** "F-22 · vence 31/08/2027 · quedan 40", and "vencido" for a lot past its expiry, which still can go out. */
function lotOptionLabel(
  row: { lot: { code: string; expiresOn: string | null }; quantity: string },
  today: string,
): string {
  const expiry = row.lot.expiresOn
    ? ` · ${row.lot.expiresOn < today ? "vencido" : "vence"} ${row.lot.expiresOn.split("-").toReversed().join("/")}`
    : "";
  return `${row.lot.code}${expiry} · quedan ${formatQuantity(row.quantity)}`;
}
