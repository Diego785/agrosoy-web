import { z } from "zod";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_REPORT_STATUSES,
  PAYERS,
  VEHICLE_COST_CATEGORIES,
} from "../domain/expense-report";

// Shared by the travel-allowance forms and the use cases; the messages are shown next to the fields.

const bolivianos = (message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, { error: message }));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Admite hasta ${max} caracteres.` })
    .optional();

const optionalId = z.union([z.literal(""), z.uuid()]).optional();

const isoDate = z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." });

const cashAdvance = z
  .string()
  .trim()
  .transform((value) => value || "0")
  .pipe(bolivianos("Escribe el monto, por ejemplo 500 o 500.50; 0 si no recibió."));

export const startExpenseReportSchema = z.object({
  /** Any day of the week; the report starts on its Monday. */
  weekOf: isoDate,
  cashAdvance,
  observations: optionalText(500),
});

export type StartExpenseReportInput = z.input<typeof startExpenseReportSchema>;

export const expenseReportHeaderSchema = z.object({
  cashAdvance,
  observations: optionalText(500),
});

export type ExpenseReportHeaderInput = z.input<typeof expenseReportHeaderSchema>;

export const expenseSchema = z.object({
  expenseDate: isoDate,
  category: z.enum(EXPENSE_CATEGORIES, { error: "Elige la categoría." }),
  amount: bolivianos("Escribe el monto, por ejemplo 150 o 150.50.").refine((value) => Number(value) > 0, {
    error: "El monto tiene que ser mayor a cero.",
  }),
  paidBy: z.enum(PAYERS, { error: "Elige quién pagó." }),
  vehicleId: optionalId,
  odometer: z
    .string()
    .trim()
    .regex(/^\d{0,7}$/, { error: "Escribe los kilómetros sin puntos, por ejemplo 125400." })
    .optional(),
  controlCode: optionalText(100),
  description: optionalText(300),
});

export type ExpenseInput = z.input<typeof expenseSchema>;

export const returnReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, { error: "Escribe qué tiene que corregir." })
    .max(300, { error: "Admite hasta 300 caracteres." }),
});

export type ReturnReasonInput = z.input<typeof returnReasonSchema>;

export const vehicleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Escribe la placa o el nombre del vehículo." })
    .max(60, { error: "Admite hasta 60 caracteres." }),
  personInChargeId: optionalId,
});

export type VehicleInput = z.input<typeof vehicleSchema>;

/** A vehicle cost Agrosoil paid outside any report: always the company's, never reimbursed. */
export const vehicleCostSchema = z.object({
  costDate: isoDate,
  category: z.enum(VEHICLE_COST_CATEGORIES, { error: "Elige el tipo de gasto." }),
  vehicleId: z.uuid({ error: "Elige el vehículo." }),
  amount: bolivianos("Escribe el monto, por ejemplo 150 o 150.50.").refine((value) => Number(value) > 0, {
    error: "El monto tiene que ser mayor a cero.",
  }),
  controlCode: optionalText(100),
  description: optionalText(300),
});

export type VehicleCostInput = z.input<typeof vehicleCostSchema>;

export const monthlyLimitSchema = z.object({
  amount: bolivianos("Escribe el límite, por ejemplo 4800."),
});

export type MonthlyLimitInput = z.input<typeof monthlyLimitSchema>;

/** The list's filters from its URL; a value that doesn't parse is ignored. */
export const expenseReportFilterSchema = z.object({
  status: z.enum(EXPENSE_REPORT_STATUSES).optional().catch(undefined),
  technician: z.uuid().optional().catch(undefined),
});
