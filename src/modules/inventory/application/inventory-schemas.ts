import { z } from "zod";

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
