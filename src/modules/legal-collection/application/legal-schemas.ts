import { z } from "zod";
import { INSTALLMENT_KINDS } from "../domain/legal-case";

// Shared by the legal-collection forms and the use cases; the messages are shown next to the fields.

const amount = (message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(z.string().regex(/^\d+(\.\d{1,2})?$/, { error: message }));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Admite hasta ${max} caracteres.` })
    .nullish()
    .transform((value) => (value ? value : null));

const optionalDate = z
  .union([z.literal(""), z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." })])
  .nullish()
  .transform((value) => (value ? value : null));

const reason = (missing: string) =>
  z.string().trim().min(5, { error: missing }).max(500, { error: "Admite hasta 500 caracteres." });

export const caseDetailsSchema = z.object({
  fileNumber: optionalText(60),
  filedOn: optionalDate,
  lawyer: optionalText(120),
  notes: optionalText(1000),
});

export const openCaseSchema = caseDetailsSchema.extend({
  customerId: z.uuid({ error: "Elige el cliente." }),
  openedOn: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
  campaignIds: z.array(z.uuid()).min(1, { error: "Elige al menos una campaña." }),
});

export const updateCaseSchema = caseDetailsSchema.extend({
  /** Only while no agreement stands. */
  campaignIds: z.array(z.uuid()).min(1, { error: "Elige al menos una campaña." }).optional(),
});

/** What administration saw for each campaign and what it charges; a different figure needs a reason. */
export const pastInterestSchema = z.object({
  lines: z
    .array(
      z.object({
        campaignId: z.uuid(),
        computedUsd: amount("Monto inválido."),
        usdAmount: amount("Escribe el monto en US$, por ejemplo 1650 o 1650.50."),
      }),
    )
    .min(1, { error: "No hay interés por cobrar." }),
  reason: z.string().trim().max(500, { error: "Admite hasta 500 caracteres." }).optional(),
});

export const agreementSchema = z.object({
  agreedOn: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
  /** The capital owed when the form opened; the agreement fails if it moved since. */
  capitalUsd: amount("Monto inválido."),
  interestUsd: amount("Escribe el interés acordado en US$, por ejemplo 3000."),
  /** Needed when the interest agreed isn't the interest owed plus the interest charged ahead. */
  interestReason: z.string().trim().max(500, { error: "Admite hasta 500 caracteres." }).optional(),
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

export const caseListSchema = z.object({
  status: z.enum(["all", "open", "in_progress", "agreement", "settled", "defaulted"]).catch("open"),
});

export type OpenCaseInput = z.input<typeof openCaseSchema>;
export type UpdateCaseInput = z.input<typeof updateCaseSchema>;
export type PastInterestInput = z.input<typeof pastInterestSchema>;
export type AgreementInput = z.input<typeof agreementSchema>;
export type CancelAgreementInput = z.input<typeof cancelAgreementSchema>;
export type CloseCaseInput = z.input<typeof closeCaseSchema>;
