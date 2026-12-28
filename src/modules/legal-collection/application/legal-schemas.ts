import { z } from "zod";
import { CASE_STAGES, INSTALLMENT_KINDS } from "../domain/legal-case";

// Shared by the legal-collection forms and the use cases; the messages are shown next to the fields.

const decimalText = (pattern: RegExp, message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(z.string().regex(pattern, { error: message }));

const amount = (message: string) => decimalText(/^\d+(\.\d{1,2})?$/, message);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Admite hasta ${max} caracteres.` })
    .nullish()
    .transform((value) => (value ? value : null));

const isoDate = z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." });

const optionalDate = z
  .union([z.literal(""), isoDate])
  .nullish()
  .transform((value) => (value ? value : null));

const reason = (missing: string) =>
  z.string().trim().min(5, { error: missing }).max(500, { error: "Admite hasta 500 caracteres." });

const optionalReason = z.string().trim().max(500, { error: "Admite hasta 500 caracteres." }).optional();

const caseDetailsFields = {
  stage: z
    .union([z.literal(""), z.enum(CASE_STAGES)])
    .nullish()
    .transform((value) => (value ? value : null)),
  fileNumber: optionalText(60),
  filedOn: optionalDate,
  lawyer: optionalText(120),
  notes: optionalText(1000),
};

const caseTermsFields = {
  ratePercent: decimalText(/^\d{1,2}(\.\d{1,2})?$/, "Escribe el porcentaje mensual, por ejemplo 3."),
  exchangeRate: decimalText(
    /^(?!0+(\.0+)?$)\d{1,4}(\.\d{1,4})?$/,
    "Escribe el tipo de cambio, por ejemplo 6.96.",
  ),
};

/** What enters a case: campaigns the customer already owes in, and debts that weren't in the system. */
const accountsFields = {
  campaigns: z.array(z.object({ campaignId: z.uuid(), interestFrom: isoDate })),
  newDebts: z
    .array(
      z.object({
        campaignId: z.uuid({ error: "Elige la campaña." }),
        capitalUsd: amount("Escribe el capital en US$, por ejemplo 1500.50."),
        interestFrom: isoDate,
      }),
    )
    .max(20),
};

const someAccount = {
  check: (data: { campaigns: unknown[]; newDebts: unknown[] }) =>
    data.campaigns.length + data.newDebts.length > 0,
  issue: { error: "Elige una campaña o agrega una deuda.", path: ["campaigns"] },
};

export const openCaseSchema = z
  .object({
    customerId: z.uuid({ error: "Elige el cliente." }),
    openedOn: isoDate,
    ...caseDetailsFields,
    ...caseTermsFields,
    ...accountsFields,
  })
  .refine(someAccount.check, someAccount.issue);

export const addAccountsSchema = z.object(accountsFields).refine(someAccount.check, someAccount.issue);

/** The rate and the exchange rate only change with permission to manage interest. */
export const updateCaseSchema = z.object({
  ...caseDetailsFields,
  ratePercent: caseTermsFields.ratePercent.optional(),
  exchangeRate: caseTermsFields.exchangeRate.optional(),
});

/** Interest fixed at a day: what the page showed and what is charged; another figure needs its reason. */
export const fixInterestSchema = z.object({
  campaignId: z.uuid(),
  throughOn: isoDate,
  computedUsd: amount("Monto inválido."),
  usdAmount: amount("Escribe el monto en US$, por ejemplo 1650 o 1650.50."),
  reason: optionalReason,
  /** Whether it stops running after that day. */
  close: z.boolean().default(false),
});

export const interestStartSchema = z.object({ campaignId: z.uuid(), interestFrom: isoDate });

export const agreementSchema = z.object({
  agreedOn: isoDate,
  /** The capital owed when the form opened; the agreement fails if it moved since. */
  capitalUsd: amount("Monto inválido."),
  interestUsd: amount("Escribe el interés acordado en US$, por ejemplo 3000."),
  /** Needed when the interest agreed isn't the interest owed plus the interest charged ahead. */
  interestReason: optionalReason,
  installments: z
    .array(
      z.object({
        dueOn: z.iso.date({ error: "Escribe la fecha de cada cuota como dd/mm/aaaa." }),
        kind: z.enum(INSTALLMENT_KINDS),
        usdAmount: amount("Escribe el monto de cada cuota en US$, por ejemplo 1000."),
      }),
    )
    .min(1, { error: "Agrega al menos una cuota." })
    .max(60, { error: "Admite hasta 60 cuotas." }),
  notes: optionalText(500),
});

export const cancelAgreementSchema = z.object({
  reason: reason("Explica por qué se anula el acuerdo."),
});

export const closeCaseSchema = z.object({
  reason: reason("Explica por qué se cierra el caso."),
});

export const removeCaseSchema = z.object({
  reason: reason("Explica por qué sale de cobranza legal."),
});

export const voidInterestSchema = z.object({
  reason: reason("Explica por qué se deshace."),
});

export const caseListSchema = z.object({
  status: z.enum(["all", "open", "in_progress", "agreement", "settled", "defaulted"]).catch("open"),
});

export type OpenCaseInput = z.input<typeof openCaseSchema>;
export type AddAccountsInput = z.input<typeof addAccountsSchema>;
export type UpdateCaseInput = z.input<typeof updateCaseSchema>;
export type FixInterestInput = z.input<typeof fixInterestSchema>;
export type InterestStartInput = z.input<typeof interestStartSchema>;
export type AgreementInput = z.input<typeof agreementSchema>;
export type ReasonInput = { reason: string };
