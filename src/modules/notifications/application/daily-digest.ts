import type { Actor } from "@/shared/application/actor";
import { can } from "@/shared/application/permissions";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import type {
  StockMinimumRow,
  TransferListItem,
  Warehouse,
  WarehouseStockRow,
} from "@/modules/inventory/application/inventory-ports";
import { daysBetween, EXPIRY_ALERT_DAYS, isBelowMinimum } from "@/modules/inventory/domain/stock";
import { isOverdue } from "@/modules/inventory/domain/transfer";
import { installmentAlerts } from "@/modules/legal-collection/application/legal-use-cases";
import { portfolioStatement } from "@/modules/receivables/application/statement-use-cases";
import type { Digest, DigestCustomer, DigestInstallment, DigestTransfer } from "../domain/daily-email";
import type { NotificationDeps } from "./notification-ports";

/** What every person's email is drawn from, read once per run. */
export type DigestSources = {
  warehouses: Warehouse[];
  stock: WarehouseStockRow[];
  minimums: StockMinimumRow[];
  inTransit: TransferListItem[];
  /** Read with the first person allowed to see the whole portfolio, and kept for the rest. */
  overdueCustomers: (actor: Actor) => Promise<DigestCustomer[]>;
  /** Read with the first person who manages legal collection, and kept for the rest. */
  legalInstallments: (actor: Actor) => Promise<DigestInstallment[]>;
};

export async function loadDigestSources(
  deps: Pick<NotificationDeps, "inventory" | "statements" | "legal">,
): Promise<DigestSources> {
  const [warehouses, stock, minimums, inTransit] = await Promise.all([
    deps.inventory.warehouses.list(),
    deps.inventory.reader.warehouseStock({}),
    deps.inventory.minimums.list({}),
    deps.inventory.transfers.list({ status: "in_transit" }),
  ]);
  let overdue: Promise<DigestCustomer[]> | undefined;
  let installments: Promise<DigestInstallment[]> | undefined;
  return {
    warehouses,
    stock,
    minimums,
    inTransit,
    overdueCustomers: (actor) =>
      (overdue ??= portfolioStatement(deps.statements, actor, { technicianId: "all", status: "owing" }).then(
        (portfolio) =>
          portfolio.customers
            .flatMap((customer) =>
              customer.overdue ? [{ id: customer.key, name: customer.name, overdue: customer.overdue }] : [],
            )
            // The largest first: the email lists only the first ones.
            .toSorted((a, b) => Money.parse(b.overdue).compare(Money.parse(a.overdue))),
      )),
    legalInstallments: (actor) => (installments ??= installmentAlerts(deps.legal, actor)),
  };
}

/**
 * What waits for one person today (D66). A keeper gets the warehouses they keep: lots expired or
 * expiring within 30 days, presentations below their minimum and transfers on their way there.
 * Administration (`inventory.manage`) gets the same for warehouses nobody keeps, and transfers in
 * transit more than 3 days anywhere; whoever collects (`payments.manage`), the customers with
 * overdue debt (D37); whoever manages legal collection, the agreements' installments overdue or due
 * within 7 days (D69).
 */
export async function digestFor(sources: DigestSources, actor: Actor, today: string): Promise<Digest> {
  const sees = can(actor, "inventory.view");
  const manages = sees && can(actor, "inventory.manage");
  const kept = new Set(
    sees
      ? sources.warehouses
          .filter(
            (warehouse) =>
              warehouse.isActive &&
              (warehouse.keeper?.id === actor.id || (manages && warehouse.keeper === null)),
          )
          .map((warehouse) => warehouse.id)
      : [],
  );
  const transfer = (item: TransferListItem): DigestTransfer => ({
    id: item.id,
    shippedOn: item.shippedOn,
    from: { id: item.from.id, name: item.from.name },
    to: { id: item.to.id, name: item.to.name },
    lineCount: item.lineCount,
    days: daysBetween(item.shippedOn, today),
  });

  return {
    expiringLots: sources.stock
      .flatMap((row) => {
        if (!kept.has(row.warehouse.id) || row.lot.expiresOn === null) return [];
        const days = daysBetween(today, row.lot.expiresOn);
        if (days > EXPIRY_ALERT_DAYS) return [];
        return [
          {
            warehouse: row.warehouse,
            presentation: row.presentation,
            lotCode: row.lot.code,
            expiresOn: row.lot.expiresOn,
            days,
            quantity: row.quantity,
          },
        ];
      })
      .toSorted((a, b) => a.days - b.days),
    belowMinimum: sources.minimums
      .filter(
        (row) =>
          kept.has(row.warehouse.id) && isBelowMinimum(Quantity.parse(row.held), Quantity.parse(row.minimum)),
      )
      .map((row) => ({
        warehouse: { id: row.warehouse.id, name: row.warehouse.name },
        presentation: row.presentation,
        minimum: row.minimum,
        held: row.held,
      })),
    transfersToReceive: sources.inTransit.filter((item) => kept.has(item.to.id)).map(transfer),
    lateTransfers: manages
      ? sources.inTransit.filter((item) => !kept.has(item.to.id) && isOverdue(item, today)).map(transfer)
      : [],
    overdueCustomers:
      can(actor, "payments.manage") && can(actor, "statements.view")
        ? await sources.overdueCustomers(actor)
        : [],
    legalInstallments: can(actor, "legal.manage") ? await sources.legalInstallments(actor) : [],
  };
}
