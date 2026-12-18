import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { countDifferences, countPostings, type CountStatus } from "../domain/count";
import { lotRecord } from "../domain/stock";
import type {
  CountListItem,
  CountRepository,
  CountView,
  InventoryLookups,
  LotRepository,
  StockLedger,
  StockPresentation,
  WarehouseRepository,
} from "./inventory-ports";
import { countLineSchema, countReasonSchema, openCountSchema } from "./inventory-schemas";
import { postStock } from "./stock-service";

export type CountDeps = {
  counts: CountRepository;
  warehouses: WarehouseRepository;
  lots: LotRepository;
  stock: StockLedger;
  lookups: InventoryLookups;
  audit: AuditTrail;
};

/** The warehouse's keeper counts it; administration can count any warehouse. */
export function canEnterCount(actor: Actor, count: Pick<CountView, "warehouse">): boolean {
  if (can(actor, "inventory.manage")) return true;
  return can(actor, "inventory.count") && count.warehouse.keeperId === actor.id;
}

export async function openCount(
  deps: Pick<CountDeps, "counts" | "warehouses" | "lookups" | "audit">,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "inventory.manage");
  const data = validateInput(openCountSchema, input);
  const warehouse = await deps.warehouses.findById(data.warehouseId);
  if (!warehouse?.isActive) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { warehouseId: ["Elige un almacén activo."] },
    });
  }
  if (await deps.counts.activeIn(warehouse.id)) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { warehouseId: ["Ese almacén ya tiene un conteo sin aprobar."] },
    });
  }
  const presentationIds = [...new Set(data.presentationIds ?? [])];
  if (presentationIds.length > 0) {
    // The opening stock is the whole warehouse: a partial count only corrects what is already there.
    if (!(await deps.counts.hasApproved(warehouse.id))) {
      throw new DomainError("VALIDATION_FAILED", {
        fieldErrors: {
          presentationIds: ["El primer conteo de un almacén es completo: de él sale su stock inicial."],
        },
      });
    }
    for (const presentationId of presentationIds) {
      if (!(await deps.lookups.isActivePresentation(presentationId))) {
        throw new DomainError("VALIDATION_FAILED", {
          fieldErrors: { presentationIds: ["Elige productos activos."] },
        });
      }
    }
  }
  const created = await deps.counts.insert(
    { warehouseId: warehouse.id, countDate: data.countDate, presentationIds },
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.open_count",
    entityType: "stock_count",
    entityId: created.id,
    payload: { name: warehouse.name, countDate: data.countDate, presentationIds },
  });
  return created;
}

export async function listCounts(deps: Pick<CountDeps, "counts">, actor: Actor): Promise<CountListItem[]> {
  assertCan(actor, "inventory.view");
  return deps.counts.list();
}

/**
 * A count with its lots. The count is blind (proposal, section 7): what the system held shows only
 * to administration, and to everyone once it is approved.
 */
export async function getCount(
  deps: Pick<CountDeps, "counts">,
  actor: Actor,
  countId: unknown,
): Promise<CountView> {
  assertCan(actor, "inventory.view");
  const count = await findCount(deps.counts, countId);
  if (can(actor, "inventory.manage") || count.status === "approved") return count;
  return { ...count, lines: count.lines.map((line) => ({ ...line, system: null })) };
}

/** What the keeper found of a lot: written again, it replaces what they entered before. */
export async function saveCountLine(
  deps: Pick<CountDeps, "counts" | "lots" | "lookups">,
  actor: Actor,
  countId: unknown,
  input: unknown,
): Promise<void> {
  const count = await countToEnter(deps.counts, actor, countId);
  const data = validateInput(countLineSchema, input);
  if (!(await deps.lookups.isActivePresentation(data.presentationId))) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { presentationId: ["Elige un producto activo."] },
    });
  }
  if (count.products.length > 0 && !count.products.some((product) => product.id === data.presentationId)) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { presentationId: ["Este conteo es solo de los productos elegidos al abrirlo."] },
    });
  }
  const lot = await deps.lots.findOrCreate(
    lotRecord({ presentationId: data.presentationId, code: data.lotCode, expiresOn: data.expiresOn }),
    actor.id,
  );
  await deps.counts.saveLine(count.id, lot.id, Quantity.parse(data.quantity), actor.id);
}

export async function removeCountLine(
  deps: Pick<CountDeps, "counts">,
  actor: Actor,
  countId: unknown,
  lineId: unknown,
): Promise<void> {
  const count = await countToEnter(deps.counts, actor, countId);
  await deps.counts.removeLine(count.id, validateInput(z.uuid(), lineId));
}

/**
 * The keeper finished counting: what the system holds right now is kept beside each lot, so later
 * movements don't change the differences administration reviews. A partial count keeps only its
 * products: the rest of the warehouse wasn't counted, so it can't come out short.
 */
export async function submitCount(
  deps: Pick<CountDeps, "counts" | "stock" | "audit">,
  actor: Actor,
  countId: unknown,
): Promise<void> {
  const count = await countToEnter(deps.counts, actor, countId);
  const covered = new Set(count.products.map((product) => product.id));
  const held = (await deps.stock.warehouseBalances(count.warehouse.id)).filter(
    (balance) => covered.size === 0 || covered.has(balance.presentationId),
  );
  await deps.counts.saveSystemQuantities(count.id, held);
  await deps.counts.setStatus(count.id, "open", "submitted", { actorId: actor.id });
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.submit_count",
    entityType: "stock_count",
    entityId: count.id,
    payload: { name: count.warehouse.name, lots: count.lines.length },
  });
}

/** Administration sends a finished count back to be counted again. */
export async function reopenCount(
  deps: Pick<CountDeps, "counts" | "audit">,
  actor: Actor,
  countId: unknown,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const count = await countIn(deps.counts, countId, ["submitted"]);
  await deps.counts.clearSystemQuantities(count.id);
  await deps.counts.setStatus(count.id, "submitted", "open", { actorId: actor.id });
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.reopen_count",
    entityType: "stock_count",
    entityId: count.id,
    payload: { name: count.warehouse.name },
  });
}

/**
 * Administration approves the differences with a reason: each becomes a movement dated the day of the
 * count, `opening` stock on the warehouse's first approved count (D51).
 */
export async function approveCount(
  deps: Pick<CountDeps, "counts" | "stock" | "audit">,
  actor: Actor,
  countId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const { reason } = validateInput(countReasonSchema, input);
  const count = await countIn(deps.counts, countId, ["submitted"]);
  const isOpening = !(await deps.counts.hasApproved(count.warehouse.id));
  const differences = countDifferences(
    count.lines.map((line) => ({
      lotId: line.lot.id,
      counted: line.counted === null ? null : Quantity.parse(line.counted),
      system: line.system === null ? null : Quantity.parse(line.system),
    })),
  );
  await deps.counts.setStatus(count.id, "submitted", "approved", { actorId: actor.id, reason, isOpening });
  await postStock(
    deps.stock,
    countPostings({
      countId: count.id,
      warehouseId: count.warehouse.id,
      date: count.countDate,
      isOpening,
      differences,
    }),
    actor.id,
  );
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.approve_count",
    entityType: "stock_count",
    entityId: count.id,
    payload: { name: count.warehouse.name, differences: differences.length, isOpening, reason },
  });
}

/** A count that went wrong is cancelled with a reason, before it is approved; it moves no stock. */
export async function cancelCount(
  deps: Pick<CountDeps, "counts" | "audit">,
  actor: Actor,
  countId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const { reason } = validateInput(countReasonSchema, input);
  const count = await countIn(deps.counts, countId, ["open", "submitted"]);
  await deps.counts.setStatus(count.id, count.status, "cancelled", { actorId: actor.id, reason });
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.cancel_count",
    entityType: "stock_count",
    entityId: count.id,
    payload: { name: count.warehouse.name, reason },
  });
}

/** What opening a count offers: the products, and the warehouses a partial count can be opened in. */
export async function openCountOptions(
  deps: Pick<CountDeps, "counts" | "lookups">,
  actor: Actor,
): Promise<{ presentations: StockPresentation[]; openedWarehouseIds: string[] }> {
  assertCan(actor, "inventory.manage");
  const [presentations, openedWarehouseIds] = await Promise.all([
    deps.lookups.presentationOptions(),
    deps.counts.warehousesWithOpening(),
  ]);
  return { presentations, openedWarehouseIds };
}

/** The presentations a count can list, and the active warehouses one can be opened in. */
export async function countFormOptions(
  deps: Pick<CountDeps, "lookups">,
  actor: Actor,
): Promise<{ presentations: StockPresentation[] }> {
  assertCan(actor, "inventory.view");
  return { presentations: await deps.lookups.presentationOptions() };
}

async function findCount(counts: CountRepository, countId: unknown): Promise<CountView> {
  const id = validateInput(z.uuid(), countId);
  const count = await counts.findById(id);
  if (!count) throw new DomainError("NOT_FOUND", { entity: "stock_count", id });
  return count;
}

async function countIn(
  counts: CountRepository,
  countId: unknown,
  statuses: CountStatus[],
): Promise<CountView> {
  const count = await findCount(counts, countId);
  if (!statuses.includes(count.status)) throw new DomainError("INVALID_STATE", { status: count.status });
  return count;
}

/** An open count the actor may enter: its warehouse's keeper, or administration. */
async function countToEnter(counts: CountRepository, actor: Actor, countId: unknown): Promise<CountView> {
  const count = await countIn(counts, countId, ["open"]);
  if (!canEnterCount(actor, count)) throw new DomainError("FORBIDDEN", { reason: "not_the_keeper" });
  return count;
}
