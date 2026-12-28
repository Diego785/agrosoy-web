import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { optionalText } from "@/shared/domain/text";
import type { StockLocation } from "../domain/stock";
import { withdrawalPostings, type WithdrawalStatus } from "../domain/withdrawal";
import type {
  InventoryLookups,
  LotRepository,
  StockLedger,
  WarehouseRepository,
  WithdrawalListItem,
  WithdrawalRepository,
  WithdrawalView,
} from "./inventory-ports";
import { countReasonSchema, withdrawalSchema } from "./inventory-schemas";
import { postStock, reverseStock } from "./stock-service";

export type WithdrawalDeps = {
  withdrawals: WithdrawalRepository;
  warehouses: WarehouseRepository;
  lots: LotRepository;
  stock: StockLedger;
  lookups: InventoryLookups;
  audit: AuditTrail;
  /** Today's business date in Bolivia; voids are dated the day they happen. */
  today: () => string;
};

/** "12,5" from "12.500", for the messages next to the form. */
const quantityText = (quantity: Quantity) =>
  quantity
    .toDecimalString()
    .replace(/\.?0+$/, "")
    .replace(".", ",");

/** A technician records their own; keepers and administration record for any of them (D44, D50). */
function recordsForOthers(actor: Actor): boolean {
  return actor.role !== "sales_technician";
}

/** The warehouse's keeper confirms what left or came back; administration can too. */
export function canConfirmWithdrawal(actor: Actor, withdrawal: Pick<WithdrawalView, "warehouse">): boolean {
  return can(actor, "inventory.manage") || withdrawal.warehouse.keeperId === actor.id;
}

/**
 * A mistake is voided with a reason: by administration at any time; by whoever recorded it, or the
 * keeper, while it is unconfirmed.
 */
export function canVoidWithdrawal(
  actor: Actor,
  withdrawal: Pick<WithdrawalView, "warehouse" | "status" | "recordedBy">,
): boolean {
  if (withdrawal.status === "voided") return false;
  if (can(actor, "inventory.manage")) return true;
  return (
    withdrawal.status === "recorded" &&
    (withdrawal.recordedBy === actor.id || withdrawal.warehouse.keeperId === actor.id)
  );
}

/**
 * Product taken out of a warehouse without a note, or brought back unsold (D44). The stock moves at
 * once, from the warehouse to the technician or back; the keeper confirms it afterwards.
 */
export async function recordWithdrawal(
  deps: Pick<WithdrawalDeps, "withdrawals" | "warehouses" | "lots" | "stock" | "lookups" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "inventory.withdraw");
  const data = validateInput(withdrawalSchema, input);
  const fieldErrors: Record<string, string[]> = {};
  const fail = (field: string, message: string) => (fieldErrors[field] = [message]);

  const technicianId = recordsForOthers(actor) ? data.technicianId || "" : actor.id;
  if (!technicianId) fail("technicianId", "Elige el técnico.");
  else if (technicianId !== actor.id && !(await deps.lookups.isKeeperCandidate(technicianId))) {
    fail("technicianId", "Elige un técnico activo.");
  }
  const warehouse = await deps.warehouses.findById(data.warehouseId);
  if (!warehouse?.isActive) fail("warehouseId", "Elige un almacén activo.");
  // Dated before the opening stock, it would come out before the stock came in: the kardex would go
  // negative (Santa Rosa, 17 December).
  const openedOn = warehouse ? await deps.warehouses.openingDate(warehouse.id) : null;
  if (openedOn && data.withdrawalDate < openedOn) {
    fail(
      "withdrawalDate",
      `El stock inicial de este almacén es del ${openedOn.split("-").reverse().join("/")}: el retiro no puede ser anterior.`,
    );
  }
  for (const [index, line] of data.lines.entries()) {
    const lot = await deps.lots.findById(line.lotId);
    if (lot?.presentationId !== line.presentationId)
      fail(`lines.${index}.lotId`, "Ese lote no es de este producto.");
    if (Quantity.parse(line.quantity).isZero())
      fail(`lines.${index}.quantity`, "La cantidad debe ser mayor que 0.");
  }
  if (Object.keys(fieldErrors).length > 0 || !warehouse)
    throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  // What leaves must be there: in the warehouse going out, with the technician coming back.
  const from: StockLocation = data.direction === "out" ? { warehouseId: warehouse.id } : { technicianId };
  const needed = new Map<string, Quantity>();
  for (const line of data.lines) {
    needed.set(line.lotId, (needed.get(line.lotId) ?? Quantity.zero()).add(Quantity.parse(line.quantity)));
  }
  for (const [index, line] of data.lines.entries()) {
    const quantity = needed.get(line.lotId)!;
    const available = await deps.stock.quantityAt(from, line.lotId);
    if (available.compare(quantity) < 0) {
      const where = data.direction === "out" ? "en el almacén" : "en manos del técnico";
      fail(`lines.${index}.quantity`, `Hay ${quantityText(available)} ${where}.`);
    }
  }
  if (Object.keys(fieldErrors).length > 0) throw new DomainError("VALIDATION_FAILED", { fieldErrors });

  const lines = data.lines.map((line) => ({ lotId: line.lotId, quantity: Quantity.parse(line.quantity) }));
  const created = await deps.withdrawals.insert(
    {
      direction: data.direction,
      warehouseId: warehouse.id,
      technicianId,
      withdrawalDate: data.withdrawalDate,
      observations: optionalText(data.observations) ?? null,
      lines,
    },
    actor.id,
  );
  await postStock(
    deps.stock,
    withdrawalPostings({
      withdrawalId: created.id,
      direction: data.direction,
      warehouseId: warehouse.id,
      technicianId,
      date: data.withdrawalDate,
      lines,
    }),
    actor.id,
  );
  const recorded = await deps.withdrawals.findById(created.id);
  await deps.audit.record({
    actorId: actor.id,
    action: data.direction === "out" ? "inventory.record_withdrawal" : "inventory.record_withdrawal_return",
    entityType: "withdrawal",
    entityId: created.id,
    payload: { name: recorded?.technician.name ?? null, warehouse: warehouse.name, lines: lines.length },
  });
  return created;
}

export async function listWithdrawals(
  deps: Pick<WithdrawalDeps, "withdrawals">,
  actor: Actor,
  input: unknown,
): Promise<WithdrawalListItem[]> {
  assertCan(actor, "inventory.view");
  const { status } = validateInput(
    z.object({ status: z.enum(["recorded", "confirmed", "voided"]).optional().catch(undefined) }),
    input,
  );
  return deps.withdrawals.list({ status: status as WithdrawalStatus | undefined });
}

export async function getWithdrawal(
  deps: Pick<WithdrawalDeps, "withdrawals">,
  actor: Actor,
  withdrawalId: unknown,
): Promise<WithdrawalView> {
  assertCan(actor, "inventory.view");
  return findWithdrawal(deps.withdrawals, withdrawalId);
}

/** The warehouse's keeper says the product left, or came back, as recorded. */
export async function confirmWithdrawal(
  deps: Pick<WithdrawalDeps, "withdrawals" | "audit">,
  actor: Actor,
  withdrawalId: unknown,
): Promise<void> {
  const withdrawal = await findWithdrawal(deps.withdrawals, withdrawalId);
  if (!canConfirmWithdrawal(actor, withdrawal))
    throw new DomainError("FORBIDDEN", { reason: "not_the_keeper" });
  if (withdrawal.status !== "recorded") throw new DomainError("INVALID_STATE", { status: withdrawal.status });
  await deps.withdrawals.markConfirmed(withdrawal.id, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.confirm_withdrawal",
    entityType: "withdrawal",
    entityId: withdrawal.id,
    payload: { name: withdrawal.technician.name, warehouse: withdrawal.warehouse.name },
  });
}

/** A mistake is voided with a reason, and its stock goes back where it was (D6). */
export async function voidWithdrawal(
  deps: Pick<WithdrawalDeps, "withdrawals" | "stock" | "audit" | "today">,
  actor: Actor,
  withdrawalId: unknown,
  input: unknown,
): Promise<void> {
  const { reason } = validateInput(countReasonSchema, input);
  const withdrawal = await findWithdrawal(deps.withdrawals, withdrawalId);
  if (withdrawal.status === "voided") throw new DomainError("INVALID_STATE", { status: withdrawal.status });
  if (!canVoidWithdrawal(actor, withdrawal)) throw new DomainError("FORBIDDEN", { reason: "cannot_void" });
  await deps.withdrawals.markVoided(withdrawal.id, reason, actor.id);
  await reverseStock(deps.stock, { type: "withdrawal", id: withdrawal.id }, deps.today(), actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.void_withdrawal",
    entityType: "withdrawal",
    entityId: withdrawal.id,
    payload: { name: withdrawal.technician.name, reason },
  });
}

async function findWithdrawal(
  withdrawals: WithdrawalRepository,
  withdrawalId: unknown,
): Promise<WithdrawalView> {
  const id = validateInput(z.uuid(), withdrawalId);
  const withdrawal = await withdrawals.findById(id);
  if (!withdrawal) throw new DomainError("NOT_FOUND", { entity: "withdrawal", id });
  return withdrawal;
}
