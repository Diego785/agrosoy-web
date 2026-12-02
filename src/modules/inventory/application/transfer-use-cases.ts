import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { optionalText } from "@/shared/domain/text";
import { missing, receiptPostings, shipmentPostings, type TransferStatus } from "../domain/transfer";
import type {
  LotRepository,
  StockLedger,
  TransferListItem,
  TransferRepository,
  TransferView,
  WarehouseRepository,
} from "./inventory-ports";
import { countReasonSchema, receiptSchema, transferSchema } from "./inventory-schemas";
import { postStock, reverseStock } from "./stock-service";

export type TransferDeps = {
  transfers: TransferRepository;
  warehouses: WarehouseRepository;
  lots: LotRepository;
  stock: StockLedger;
  audit: AuditTrail;
  /** Today's business date in Bolivia; voids are dated the day they happen. */
  today: () => string;
};

const quantityText = (quantity: Quantity) =>
  quantity
    .toDecimalString()
    .replace(/\.?0+$/, "")
    .replace(".", ",");

/** Administration, or the warehouse's own keeper. */
const keeps = (actor: Actor, keeperId: string | null) =>
  can(actor, "inventory.manage") || (keeperId !== null && keeperId === actor.id);

/** The origin's keeper ships, and voids while in transit; administration can do both. */
export function canShipFrom(actor: Actor, warehouse: { keeperId: string | null }): boolean {
  return keeps(actor, warehouse.keeperId);
}

/** The destination's keeper receives; administration can too. */
export function canReceive(actor: Actor, transfer: Pick<TransferView, "to" | "status">): boolean {
  return transfer.status === "in_transit" && keeps(actor, transfer.to.keeperId);
}

export function canVoidTransfer(actor: Actor, transfer: Pick<TransferView, "from" | "status">): boolean {
  return transfer.status === "in_transit" && keeps(actor, transfer.from.keeperId);
}

/**
 * The origin ships product to another warehouse (proposal, section 7): it leaves the origin's stock
 * at once and is in transit until the destination receives it.
 */
export async function shipTransfer(
  deps: Pick<TransferDeps, "transfers" | "warehouses" | "lots" | "stock" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "inventory.view");
  const data = validateInput(transferSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const fail = (field: string, message: string) => (fieldErrors[field] = [message]);
  const [from, to] = await Promise.all([
    deps.warehouses.findById(data.fromWarehouseId),
    deps.warehouses.findById(data.toWarehouseId),
  ]);
  if (!from?.isActive) fail("fromWarehouseId", "Elige un almacén activo.");
  if (!to?.isActive) fail("toWarehouseId", "Elige un almacén activo.");
  if (from && !canShipFrom(actor, { keeperId: from.keeper?.id ?? null })) {
    throw new DomainError("FORBIDDEN", { reason: "not_the_keeper" });
  }
  const needed = new Map<string, Quantity>();
  for (const [index, line] of data.lines.entries()) {
    const lot = await deps.lots.findById(line.lotId);
    if (lot?.presentationId !== line.presentationId)
      fail(`lines.${index}.lotId`, "Ese lote no es de este producto.");
    const quantity = Quantity.parse(line.quantity);
    if (quantity.isZero()) fail(`lines.${index}.quantity`, "La cantidad debe ser mayor que 0.");
    needed.set(line.lotId, (needed.get(line.lotId) ?? Quantity.zero()).add(quantity));
  }
  if (from) {
    for (const [index, line] of data.lines.entries()) {
      const available = await deps.stock.warehouseQuantity(from.id, line.lotId);
      if (available.compare(needed.get(line.lotId)!) < 0) {
        fail(`lines.${index}.quantity`, `Hay ${quantityText(available)} en el almacén.`);
      }
    }
  }
  if (Object.keys(fieldErrors).length > 0 || !from || !to)
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  const lines = data.lines.map((line) => ({ lotId: line.lotId, quantity: Quantity.parse(line.quantity) }));
  const created = await deps.transfers.insert(
    {
      fromWarehouseId: from.id,
      toWarehouseId: to.id,
      shippedOn: data.shippedOn,
      observations: optionalText(data.observations) ?? null,
      lines,
    },
    actor.id,
  );
  await postStock(
    deps.stock,
    shipmentPostings({ transferId: created.id, warehouseId: from.id, date: data.shippedOn, lines }),
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.ship_transfer",
    entityType: "warehouse_transfer",
    entityId: created.id,
    payload: { name: `${from.name} → ${to.name}`, lines: lines.length },
  });
  return created;
}

/**
 * The destination says what arrived of each line: that comes into its stock, and what didn't arrive
 * stays recorded as a difference for administration (proposal, section 7).
 */
export async function receiveTransfer(
  deps: Pick<TransferDeps, "transfers" | "stock" | "audit">,
  actor: Actor,
  transferId: unknown,
  input: unknown,
): Promise<void> {
  const transfer = await findTransfer(deps.transfers, transferId);
  if (transfer.status !== "in_transit") throw new DomainError("INVALID_STATE", { status: transfer.status });
  if (!canReceive(actor, transfer)) throw new DomainError("FORBIDDEN", { reason: "not_the_keeper" });
  const data = validateInput(receiptSchema, input);
  if (data.receivedOn < transfer.shippedOn) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { receivedOn: ["No puede llegar antes de salir."] },
    });
  }
  const typed = new Map(data.lines.map((line) => [line.lineId, Quantity.parse(line.received)]));
  const fieldErrors: Record<string, string[]> = {};
  const received = new Map<string, Quantity>();
  transfer.lines.forEach((line, index) => {
    const quantity = typed.get(line.id) ?? Quantity.parse(line.quantity);
    if (quantity.compare(Quantity.parse(line.quantity)) > 0) {
      fieldErrors[`lines.${index}.received`] = ["No puede llegar más de lo que salió."];
    }
    received.set(line.id, quantity);
  });
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  await deps.transfers.markReceived(
    transfer.id,
    { receivedOn: data.receivedOn, note: optionalText(data.note) ?? null, received },
    actor.id,
  );
  await postStock(
    deps.stock,
    receiptPostings({
      transferId: transfer.id,
      warehouseId: transfer.to.id,
      date: data.receivedOn,
      lines: transfer.lines.map((line) => ({ lotId: line.lot.id, quantity: received.get(line.id)! })),
    }),
    actor.id,
  );
  const short = transfer.lines.filter((line) =>
    missing(Quantity.parse(line.quantity), received.get(line.id)!).isPositive(),
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.receive_transfer",
    entityType: "warehouse_transfer",
    entityId: transfer.id,
    payload: { name: `${transfer.from.name} → ${transfer.to.name}`, shortLines: short.length },
  });
}

/** Shipped by mistake: voided while in transit, and the product is back in the origin (D6). */
export async function voidTransfer(
  deps: Pick<TransferDeps, "transfers" | "stock" | "audit" | "today">,
  actor: Actor,
  transferId: unknown,
  input: unknown,
): Promise<void> {
  const { reason } = validateInput(countReasonSchema, input);
  const transfer = await findTransfer(deps.transfers, transferId);
  if (transfer.status !== "in_transit") throw new DomainError("INVALID_STATE", { status: transfer.status });
  if (!canVoidTransfer(actor, transfer)) throw new DomainError("FORBIDDEN", { reason: "not_the_keeper" });
  await deps.transfers.markVoided(transfer.id, reason, actor.id);
  await reverseStock(deps.stock, { type: "warehouse_transfer", id: transfer.id }, deps.today(), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.void_transfer",
    entityType: "warehouse_transfer",
    entityId: transfer.id,
    payload: { name: `${transfer.from.name} → ${transfer.to.name}`, reason },
  });
}

export async function listTransfers(
  deps: Pick<TransferDeps, "transfers">,
  actor: Actor,
  input: unknown,
): Promise<TransferListItem[]> {
  assertCan(actor, "inventory.view");
  const { status } = validateInput(
    z.object({ status: z.enum(["in_transit", "received", "voided"]).optional().catch(undefined) }),
    input,
  );
  return deps.transfers.list({ status: status as TransferStatus | undefined });
}

export async function getTransfer(
  deps: Pick<TransferDeps, "transfers">,
  actor: Actor,
  transferId: unknown,
): Promise<TransferView> {
  assertCan(actor, "inventory.view");
  return findTransfer(deps.transfers, transferId);
}

async function findTransfer(transfers: TransferRepository, transferId: unknown): Promise<TransferView> {
  const id = validateInput(z.uuid(), transferId);
  const transfer = await transfers.findById(id);
  if (!transfer) throw new DomainError("NOT_FOUND", { entity: "warehouse_transfer", id });
  return transfer;
}
