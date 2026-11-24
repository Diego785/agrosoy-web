import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { normalizeForComparison } from "@/shared/domain/text";
import { expiryStatus } from "../domain/stock";
import type {
  InTransitRow,
  KardexMovement,
  StockPresentation,
  StockReader,
  TechnicianStockRow,
  Warehouse,
  WarehouseRepository,
  WarehouseStockRow,
} from "./inventory-ports";

export type StockQueryDeps = {
  reader: StockReader;
  warehouses: WarehouseRepository;
  /** Today's business date in Bolivia, for how close each lot is to expiring. */
  today: () => string;
};

export const stockFilterSchema = z.object({
  warehouseId: z
    .union([z.literal(""), z.uuid()])
    .optional()
    .catch(undefined),
  text: z.string().trim().max(100).catch(""),
  /** Only lots expired or expiring within 90 days. */
  expiring: z.boolean().catch(false),
});

/**
 * What each warehouse holds, lot by lot. Technicians and keepers see every warehouse, as the proposal
 * says (M1); the filter narrows it to one, a product, or the lots about to expire.
 */
export async function listWarehouseStock(
  deps: Pick<StockQueryDeps, "reader" | "today">,
  actor: Actor,
  input: unknown,
): Promise<WarehouseStockRow[]> {
  assertCan(actor, "inventory.view");
  const { warehouseId, text, expiring } = validateInput(stockFilterSchema, input);
  const rows = await deps.reader.warehouseStock({
    warehouseId: warehouseId || undefined,
    text: normalizeForComparison(text) || undefined,
  });
  if (!expiring) return rows;
  const today = deps.today();
  return rows.filter((row) => expiryStatus(row.lot.expiresOn, today) !== null);
}

/** What each technician holds after their withdrawals, until notes cover it or it goes back (D44). */
export async function listTechnicianStock(
  deps: Pick<StockQueryDeps, "reader">,
  actor: Actor,
): Promise<TechnicianStockRow[]> {
  assertCan(actor, "inventory.view");
  return deps.reader.technicianStock();
}

/** What was shipped between warehouses and hasn't arrived yet (proposal, M8). */
export async function listInTransit(
  deps: Pick<StockQueryDeps, "reader">,
  actor: Actor,
): Promise<InTransitRow[]> {
  assertCan(actor, "inventory.view");
  return deps.reader.inTransit();
}

export type KardexView = {
  warehouse: Warehouse;
  presentation: StockPresentation;
  /** Oldest first, each with the warehouse's balance of the presentation after it. */
  movements: (KardexMovement & { balance: string })[];
};

/** The kardex of a presentation in a warehouse: every movement of its lots and the balance after each. */
export async function stockKardex(
  deps: Pick<StockQueryDeps, "reader" | "warehouses">,
  actor: Actor,
  input: unknown,
): Promise<KardexView> {
  assertCan(actor, "inventory.view");
  const { warehouseId, presentationId } = validateInput(
    z.object({ warehouseId: z.uuid(), presentationId: z.uuid() }),
    input,
  );
  const [warehouse, presentation] = await Promise.all([
    deps.warehouses.findById(warehouseId),
    deps.reader.presentation(presentationId),
  ]);
  if (!warehouse) throw new DomainError("NOT_FOUND", { entity: "warehouse", id: warehouseId });
  if (!presentation) throw new DomainError("NOT_FOUND", { entity: "presentation", id: presentationId });

  let balance = Quantity.zero();
  const movements = (await deps.reader.kardex(warehouseId, presentationId)).map((movement) => {
    balance = balance.add(Quantity.parse(movement.quantity));
    return { ...movement, balance: balance.toDecimalString() };
  });
  return { warehouse, presentation, movements };
}
