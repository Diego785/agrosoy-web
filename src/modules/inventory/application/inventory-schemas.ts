import { z } from "zod";
import { PURCHASE_TERMS } from "../domain/purchase";
import { WITHDRAWAL_DIRECTIONS } from "../domain/withdrawal";

// Shared by the inventory forms and the use cases; the messages are shown next to the fields.

const optionalId = z.union([z.literal(""), z.uuid()]).optional();

export const warehouseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Escribe el nombre del almacén." })
    .max(80, { error: "Admite hasta 80 caracteres." }),
  zoneId: optionalId,
  keeperId: optionalId,
});

export type WarehouseInput = z.input<typeof warehouseSchema>;

const isoDate = z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." });

/** Up to 3 decimals, with a point or a comma; checked again as a Quantity by the use case. */
const quantityText = (message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, { error: message }));

export const openCountSchema = z.object({
  warehouseId: z.uuid({ error: "Elige el almacén." }),
  countDate: isoDate,
  /** Only these products, for a partial count; none counts the whole warehouse. */
  presentationIds: z.array(z.uuid()).max(500).optional(),
});

export type OpenCountInput = z.input<typeof openCountSchema>;

/** A lot the keeper counted: the presentation, its code as printed (empty for S/L) and how many. */
export const countLineSchema = z.object({
  presentationId: z.uuid({ error: "Elige el producto." }),
  lotCode: z.string().trim().max(40, { error: "Admite hasta 40 caracteres." }).optional(),
  expiresOn: z.union([z.literal(""), isoDate]).optional(),
  quantity: quantityText("Escribe la cantidad, por ejemplo 24 o 12.5."),
});

export type CountLineInput = z.input<typeof countLineSchema>;

export const countReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, { error: "Explica el motivo." })
    .max(500, { error: "Admite hasta 500 caracteres." }),
});

export type CountReasonInput = z.input<typeof countReasonSchema>;

/** The expiry a lot should have had, empty for none, and why it changes (D71). */
export const lotExpirySchema = countReasonSchema.extend({
  lotId: z.uuid(),
  expiresOn: z.union([z.literal(""), isoDate]),
});

export type LotExpiryInput = z.input<typeof lotExpirySchema>;

/** Product a technician takes out, or brings back, lot by lot (D44). */
export const withdrawalSchema = z.object({
  direction: z.enum(WITHDRAWAL_DIRECTIONS),
  warehouseId: z.uuid({ error: "Elige el almacén." }),
  /** Ignored for a technician recording their own: it is always them. */
  technicianId: z.union([z.literal(""), z.uuid()]).optional(),
  withdrawalDate: isoDate,
  observations: z.string().trim().max(300, { error: "Admite hasta 300 caracteres." }).optional(),
  lines: z
    .array(
      z.object({
        presentationId: z.uuid({ error: "Elige el producto." }),
        lotId: z.uuid({ error: "Elige el lote." }),
        quantity: quantityText("Escribe la cantidad, por ejemplo 24 o 12.5."),
      }),
    )
    .min(1, { error: "Agrega al menos un producto." }),
});

export type WithdrawalInput = z.input<typeof withdrawalSchema>;

/** What the origin ships to another warehouse, lot by lot. */
export const transferSchema = z
  .object({
    fromWarehouseId: z.uuid({ error: "Elige de qué almacén sale." }),
    toWarehouseId: z.uuid({ error: "Elige a qué almacén va." }),
    shippedOn: isoDate,
    observations: z.string().trim().max(300, { error: "Admite hasta 300 caracteres." }).optional(),
    lines: z
      .array(
        z.object({
          presentationId: z.uuid({ error: "Elige el producto." }),
          lotId: z.uuid({ error: "Elige el lote." }),
          quantity: quantityText("Escribe la cantidad, por ejemplo 24 o 12.5."),
        }),
      )
      .min(1, { error: "Agrega al menos un producto." }),
  })
  .refine((transfer) => transfer.fromWarehouseId !== transfer.toWarehouseId, {
    error: "Elige otro almacén: no puede ir al mismo.",
    path: ["toWarehouseId"],
  });

export type TransferInput = z.input<typeof transferSchema>;

/** What arrived of each line; less than shipped is a difference administration reviews. */
export const receiptSchema = z.object({
  receivedOn: isoDate,
  note: z.string().trim().max(300, { error: "Admite hasta 300 caracteres." }).optional(),
  lines: z.array(
    z.object({
      lineId: z.uuid(),
      received: quantityText("Escribe lo que llegó, por ejemplo 24 o 0."),
    }),
  ),
});

export type ReceiptInput = z.input<typeof receiptSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Admite hasta ${max} caracteres.` })
    .optional();

export const supplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Escribe el nombre del proveedor." })
    .max(120, { error: "Admite hasta 120 caracteres." }),
  taxId: optionalText(30),
  phone: optionalText(40),
  contact: optionalText(80),
});

export type SupplierInput = z.input<typeof supplierSchema>;

/** A purchase received into a warehouse: lots with their expiry, quantities and dollar prices (M9). */
export const purchaseSchema = z.object({
  supplierId: z.uuid({ error: "Elige el proveedor." }),
  warehouseId: z.uuid({ error: "Elige a qué almacén entra." }),
  purchaseDate: isoDate,
  terms: z.enum(PURCHASE_TERMS, { error: "Elige contado o crédito." }),
  exchangeRate: z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .pipe(
      z.string().regex(/^\d{1,4}(\.\d{1,4})?$/, { error: "Escribe el tipo de cambio, por ejemplo 12.00." }),
    ),
  invoiceNumber: optionalText(30),
  observations: optionalText(300),
  lines: z
    .array(
      z.object({
        presentationId: z.uuid({ error: "Elige el producto." }),
        lotCode: z.string().trim().max(40, { error: "Admite hasta 40 caracteres." }).optional(),
        expiresOn: z.union([z.literal(""), isoDate]).optional(),
        quantity: quantityText("Escribe la cantidad, por ejemplo 24 o 12.5."),
        unitPrice: z
          .string()
          .trim()
          .transform((value) => value.replace(",", "."))
          .pipe(
            z
              .string()
              .regex(/^\d{1,9}(\.\d{1,2})?$/, { error: "Escribe el precio en US$, por ejemplo 9.50." }),
          ),
      }),
    )
    .min(1, { error: "Agrega al menos un producto." }),
});

export type PurchaseInput = z.input<typeof purchaseSchema>;

export const purchaseSearchSchema = z.object({
  supplierId: z.uuid().optional().catch(undefined),
  presentationId: z.uuid().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
});

/** A warehouse's minimum of a product; empty, or zero, removes it (D58). */
export const stockMinimumSchema = z.object({
  warehouseId: z.uuid({ error: "Elige el almacén." }),
  presentationId: z.uuid({ error: "Elige el producto." }),
  minimum: z.union([z.literal(""), quantityText("Escribe la cantidad mínima, por ejemplo 20.")]),
});

export type StockMinimumInput = z.input<typeof stockMinimumSchema>;
