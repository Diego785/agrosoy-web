import { z } from "zod";
import { pagingFields } from "@/shared/application/pagination";
import {
  CHARGE_CONCEPTS,
  CHARGE_DIRECTIONS,
  CURRENCIES,
  PAYMENT_METHODS,
  canLowerDebt,
} from "../domain/payment";
import { DISCOUNT_TARGETS, percentBasisPoints } from "../domain/discount";

// Shared by the collection forms and the use cases; the messages are shown next to the fields.

const decimal = (decimals: number, message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(z.string().regex(new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`), { error: message }));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Admite hasta ${max} caracteres.` })
    .optional();

const optionalId = z.union([z.literal(""), z.uuid()]).optional();

/** A document number as typed; kept as text so the form and the use case validate the same value. */
const documentNumber = (message: string) =>
  z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,8}$/, { error: message });

export const exchangeRateField = decimal(4, "Escribe el tipo de cambio, por ejemplo 12.00.");

/** How the customer paid; also what a cash note asks for when it is confirmed. */
export const paymentMethodFields = {
  currency: z.enum(CURRENCIES, { error: "Elige la moneda." }),
  method: z.enum(PAYMENT_METHODS, { error: "Elige cómo pagó." }),
  inKindDescription: optionalText(300),
  reference: optionalText(100),
};

export const paymentSchema = z
  .object({
    customerId: z.uuid({ error: "Elige el cliente." }),
    paymentDate: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
    amount: decimal(2, "Escribe el monto, por ejemplo 1500 o 1500.50."),
    exchangeRate: exchangeRateField,
    ...paymentMethodFields,
    target: z.enum(["oldest_debt", "campaign", "note", "legal"]),
    campaignId: optionalId,
    noteId: optionalId,
    observations: optionalText(500),
    concept: optionalText(200),
    /** Empty: the system gives the next number. Filled: a paper receipt keeps its printed number (D28). */
    paperReceiptNumber: z
      .union([z.literal(""), documentNumber("Escribe el número impreso, por ejemplo 2451.")])
      .optional(),
  })
  .superRefine((payment, context) => {
    if (payment.target === "campaign" && !payment.campaignId) {
      context.addIssue({ code: "custom", path: ["campaignId"], message: "Elige la campaña." });
    }
    if (payment.target === "note" && !payment.noteId) {
      context.addIssue({ code: "custom", path: ["noteId"], message: "Elige la boleta." });
    }
    if (payment.method === "in_kind" && !payment.inKindDescription) {
      context.addIssue({
        code: "custom",
        path: ["inKindDescription"],
        message: "Describe qué entregó y su valor acordado.",
      });
    }
  });

export const chargeSchema = z
  .object({
    customerId: z.uuid({ error: "Elige el cliente." }),
    campaignId: z.uuid({ error: "Elige la campaña." }),
    chargeDate: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
    concept: z.enum(CHARGE_CONCEPTS, { error: "Elige el concepto." }),
    direction: z.enum(CHARGE_DIRECTIONS).default("debit"),
    amount: decimal(2, "Escribe el monto en US$, por ejemplo 120.50."),
    reason: z
      .string()
      .trim()
      .min(5, { error: "Explica el motivo del cargo." })
      .max(500, { error: "Admite hasta 500 caracteres." }),
  })
  .superRefine((charge, context) => {
    if (charge.direction === "credit" && !canLowerDebt(charge.concept)) {
      context.addIssue({
        code: "custom",
        path: ["direction"],
        message: "Solo un ajuste de precio puede bajar la deuda.",
      });
    }
  });

/**
 * A discount on what a customer owes in one campaign, in US$ or as a percent of the interest or
 * capital owed on its day (D49).
 */
export const discountSchema = z
  .object({
    customerId: z.uuid({ error: "Elige el cliente." }),
    campaignId: z.uuid({ error: "Elige la campaña." }),
    discountDate: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
    on: z.enum(DISCOUNT_TARGETS, { error: "Elige si es sobre el interés o el capital." }),
    unit: z.enum(["usd", "percent"]).default("usd"),
    value: z.string().trim(),
    reason: z
      .string()
      .trim()
      .min(5, { error: "Explica el motivo del descuento." })
      .max(450, { error: "Admite hasta 450 caracteres." }),
  })
  .superRefine((discount, context) => {
    if (discount.unit === "percent" && percentBasisPoints(discount.value) === null) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Escribe un porcentaje entre 0,01 y 100, por ejemplo 50.",
      });
    }
    if (discount.unit === "usd" && !/^\d+([.,]\d{1,2})?$/.test(discount.value)) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Escribe el monto en US$, por ejemplo 150.50.",
      });
    }
  });

export type DiscountInput = z.input<typeof discountSchema>;

/** Debt a customer carries in at go-live in one campaign, without its detail (D29). */
export const openingBalanceSchema = z.object({
  customerId: z.uuid({ error: "Elige el cliente." }),
  campaignId: z.uuid({ error: "Elige la campaña." }),
  balanceDate: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
  amount: decimal(2, "Escribe el monto en US$, por ejemplo 1500 o 1500.50."),
  /** Most customers owe; one who paid ahead starts in their favor. */
  direction: z.enum(["owes", "in_favor"]).default("owes"),
  note: optionalText(300),
});

export const openingBalanceSearchSchema = z.object({
  text: z.string().trim().max(100).catch(""),
  status: z.enum(["recorded", "voided"]).optional().catch(undefined),
  ...pagingFields,
});

export type OpeningBalanceInput = z.input<typeof openingBalanceSchema>;

export const voidReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, { error: "Explica por qué se anula." })
    .max(500, { error: "Admite hasta 500 caracteres." }),
});

/** Where the system's receipt numbers continue (D28). */
export const nextReceiptNumberSchema = z.object({
  nextNumber: documentNumber("Escribe un número entero mayor que 0."),
});

export const dailyRateSchema = z.object({
  rateDate: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
  rate: exchangeRateField,
  /** "Usar oficial" adopts the official rate; typing one stops following it (D42). */
  source: z.enum(["typed", "official"]).default("typed"),
});

export const followOfficialRateSchema = z.object({ enabled: z.boolean() });

export const paymentSearchSchema = z.object({
  text: z.string().trim().max(100).catch(""),
  status: z.enum(["recorded", "voided"]).optional().catch(undefined),
  customerId: z
    .union([z.literal(""), z.uuid()])
    .optional()
    .catch(undefined),
  ...pagingFields,
});

export const chargeSearchSchema = z.object({
  text: z.string().trim().max(100).catch(""),
  status: z.enum(["recorded", "voided"]).optional().catch(undefined),
  ...pagingFields,
});

export type PaymentInput = z.input<typeof paymentSchema>;
export type ChargeInput = z.input<typeof chargeSchema>;
export type VoidReasonInput = z.input<typeof voidReasonSchema>;
export type DailyRateInput = z.input<typeof dailyRateSchema>;
export type NextReceiptNumberInput = z.input<typeof nextReceiptNumberSchema>;

/** Late-payment interest as administration sets it (D38). */
export const interestSettingsSchema = z.object({
  ratePercent: z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(
      z
        .string()
        .regex(/^\d{1,2}(\.\d{1,2})?$/, { error: "Escribe la tasa en %, por ejemplo 3 o 2,5." })
        .refine((value) => Number(value) > 0, { error: "La tasa tiene que ser mayor que 0." }),
    ),
  graceDays: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, { error: "Escribe los días, por ejemplo 0, 15 o 30." })
    .transform(Number)
    .pipe(z.number().max(365, { error: "Admite hasta 365 días." })),
  startsOn: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
});

/** The proposals administration charges or waives, each with the amount it saw (D38). */
export const interestDecisionSchema = z.object({
  proposals: z
    .array(z.object({ key: z.string().max(120), usdAmount: z.string().max(20) }))
    .min(1, { error: "Elige al menos un interés." })
    .max(1000),
});

export type InterestSettingsInput = z.input<typeof interestSettingsSchema>;
export type InterestDecisionInput = z.input<typeof interestDecisionSchema>;
