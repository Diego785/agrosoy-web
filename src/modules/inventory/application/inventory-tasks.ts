import type { Actor } from "@/shared/application/actor";
import { can } from "@/shared/application/permissions";
import { Quantity } from "@/shared/domain/quantity";
import { EXPIRY_ALERT_DAYS, daysBetween, isBelowMinimum } from "../domain/stock";
import { isOverdue } from "../domain/transfer";
import { canEnterCount } from "./count-use-cases";
import type {
  CountRepository,
  StockMinimumRepository,
  StockReader,
  TransferRepository,
  WarehouseRepository,
  WithdrawalRepository,
} from "./inventory-ports";
import { canReceive } from "./transfer-use-cases";
import { canConfirmWithdrawal } from "./withdrawal-use-cases";

export type InventoryTaskDeps = {
  transfers: TransferRepository;
  withdrawals: WithdrawalRepository;
  counts: CountRepository;
  warehouses: WarehouseRepository;
  reader: StockReader;
  minimums: StockMinimumRepository;
  today: () => string;
};

/** How many of a kind wait, and the one to open when it is a single one. */
export type TaskCount = { count: number; onlyId?: string };

export type InventoryTasks = {
  transfersToReceive: TaskCount & { overdue: number };
  withdrawalsToConfirm: TaskCount;
  countsToEnter: TaskCount;
  countsToApprove: TaskCount;
  /** Lots with stock already expired, or expiring within `EXPIRY_ALERT_DAYS`. */
  lots: { expired: number; expiring: number };
  belowMinimum: number;
};

const taskCount = (ids: string[]): TaskCount => ({
  count: ids.length,
  onlyId: ids.length === 1 ? ids[0] : undefined,
});

/**
 * What waits for each person in inventory (roadmap, week 4): a keeper sees the warehouses they keep;
 * administration, counts to approve, lots and minimums everywhere, and the rest where no keeper
 * handles it. Technicians have nothing to act on here.
 */
export async function inventoryTasks(deps: InventoryTaskDeps, actor: Actor): Promise<InventoryTasks | null> {
  if (!can(actor, "inventory.view")) return null;
  const manages = can(actor, "inventory.manage");
  const warehouses = await deps.warehouses.list();
  const watched = new Set(
    warehouses
      .filter((warehouse) => manages || warehouse.keeper?.id === actor.id)
      .map((warehouse) => warehouse.id),
  );
  if (watched.size === 0) return null;

  const today = deps.today();
  const [inTransit, recorded, counts, stock, minimums] = await Promise.all([
    deps.transfers.list({ status: "in_transit" }),
    deps.withdrawals.list({ status: "recorded" }),
    deps.counts.list(),
    deps.reader.warehouseStock({}),
    deps.minimums.list({}),
  ]);
  // A keeper's own work is theirs: administration sees it where a warehouse has no keeper, and
  // transfers left in transit more than TRANSFER_ALERT_DAYS (proposal, section 7).
  const ownsOrUnkept = (keeperId: string | null) => keeperId === actor.id || keeperId === null;
  const toReceive = inTransit.filter(
    (transfer) =>
      canReceive(actor, transfer) && (ownsOrUnkept(transfer.to.keeperId) || isOverdue(transfer, today)),
  );
  const toEnter = counts.filter(
    (count) =>
      count.status === "open" && canEnterCount(actor, count) && ownsOrUnkept(count.warehouse.keeperId),
  );
  const lots = stock
    .filter((row) => watched.has(row.warehouse.id) && row.lot.expiresOn !== null)
    .map((row) => daysBetween(today, row.lot.expiresOn!));
  return {
    transfersToReceive: {
      ...taskCount(toReceive.map((transfer) => transfer.id)),
      overdue: toReceive.filter((transfer) => isOverdue(transfer, today)).length,
    },
    withdrawalsToConfirm: taskCount(
      recorded
        .filter(
          (withdrawal) =>
            canConfirmWithdrawal(actor, withdrawal) && ownsOrUnkept(withdrawal.warehouse.keeperId),
        )
        .map((withdrawal) => withdrawal.id),
    ),
    countsToEnter: taskCount(toEnter.map((count) => count.id)),
    countsToApprove: taskCount(
      manages ? counts.filter((count) => count.status === "submitted").map((count) => count.id) : [],
    ),
    lots: {
      expired: lots.filter((days) => days < 0).length,
      expiring: lots.filter((days) => days >= 0 && days <= EXPIRY_ALERT_DAYS).length,
    },
    belowMinimum: minimums.filter(
      (row) =>
        watched.has(row.warehouse.id) &&
        isBelowMinimum(Quantity.parse(row.held), Quantity.parse(row.minimum)),
    ).length,
  };
}
