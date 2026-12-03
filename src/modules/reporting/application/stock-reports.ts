import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { Quantity } from "@/shared/domain/quantity";
import type {
  InTransitRow,
  StockLot,
  StockPresentation,
  WarehouseStockRow,
} from "@/modules/inventory/application/inventory-ports";
import { daysBetween, expiryStatus, type ExpiryStatus } from "@/modules/inventory/domain/stock";
import { heldSince } from "@/modules/inventory/domain/withdrawal";
import type {
  InventoryReportDeps,
  ReportMovement,
  UnconfirmedWithdrawalLine,
} from "./inventory-report-ports";
import { reportFilterFor, type ReportFilter } from "./report-filter";
import type { ReportNamed } from "./report-ports";

/** Inventory reports open to whoever sees the stock pages: every warehouse, for every role (M1). */
function inventoryFilter(actor: Actor, input: unknown): ReportFilter {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "inventory.view");
  return filter;
}

/** Whether a presentation belongs to the chosen product; everything does when none is chosen. */
async function productNarrower(
  deps: InventoryReportDeps,
  productId: string | undefined,
): Promise<(presentation: Pick<StockPresentation, "id">) => boolean> {
  if (!productId) return () => true;
  const ids = new Set(await deps.inventory.presentationIds(productId));
  return (presentation) => ids.has(presentation.id);
}

export type TechnicianHolding = {
  technician: ReportNamed;
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
  /** The day its balance last rose from zero (D44). */
  since: string;
};

export type StockReport = {
  /** Each warehouse's lots, warehouses by name, the soonest to expire first. */
  warehouses: { warehouse: ReportNamed; rows: WarehouseStockRow[] }[];
  inTransit: InTransitRow[];
  technicians: TechnicianHolding[];
  unconfirmed: UnconfirmedWithdrawalLine[];
};

/**
 * Report 9, the keeper's report (7 November): what each warehouse holds by lot, what travels between
 * warehouses, what each technician holds and since when, and the withdrawals still to confirm. A
 * chosen warehouse narrows its stock, its transfers and its withdrawals; what technicians hold is
 * theirs wherever it came from, so it shows whole.
 */
export async function stockReport(
  deps: InventoryReportDeps,
  actor: Actor,
  input: unknown,
): Promise<StockReport> {
  const filter = inventoryFilter(actor, input);
  const [ofProduct, stock, inTransit, technicianStock, unconfirmed] = await Promise.all([
    productNarrower(deps, filter.product),
    deps.stock.warehouseStock({ warehouseId: filter.warehouse }),
    deps.stock.inTransit(),
    deps.stock.technicianStock(),
    deps.inventory.unconfirmedWithdrawalLines({ warehouseId: filter.warehouse }),
  ]);

  const holders = [...new Map(technicianStock.map((row) => [row.technician.id, row.technician])).values()];
  const since = new Map(
    await Promise.all(
      holders.map(async (technician) => {
        const movements = await deps.stock.technicianKardex(technician.id);
        const held = heldSince(
          movements.map((movement) => ({
            lotId: movement.lot.id,
            date: movement.date,
            quantity: Quantity.parse(movement.quantity),
          })),
        );
        return [technician.id, held] as const;
      }),
    ),
  );

  const kept = stock.filter((row) => ofProduct(row.presentation));
  return {
    warehouses: [...Map.groupBy(kept, (row) => row.warehouse.id).values()].map((rows) => ({
      warehouse: rows[0]!.warehouse,
      rows,
    })),
    inTransit: inTransit.filter(
      (row) =>
        ofProduct(row.presentation) &&
        (filter.warehouse === undefined || [row.from.id, row.to.id].includes(filter.warehouse)),
    ),
    technicians: technicianStock
      .filter((row) => ofProduct(row.presentation))
      .map((row) => ({
        ...row,
        since: since.get(row.technician.id)?.get(row.lot.id)?.since ?? "",
      })),
    unconfirmed: unconfirmed.filter((line) => ofProduct(line.presentation)),
  };
}

export type KardexMovementRow = ReportMovement & { balance: string };

export type KardexSection = {
  presentation: StockPresentation;
  /** What the warehouse held before the first day asked for; null when the kardex starts at the beginning. */
  opening: string | null;
  movements: KardexMovementRow[];
  totals: { in: string; out: string; closing: string };
};

export type KardexReport = {
  /** A kardex is a warehouse's: nothing shows until one is chosen. */
  warehouseChosen: boolean;
  sections: KardexSection[];
};

/**
 * Report 10: the kardex of a warehouse, one table per presentation with the balance after each
 * movement. With a start date, the balance it had before opens the table; a presentation without
 * movements in the dates is left out.
 */
export async function kardexReport(
  deps: InventoryReportDeps,
  actor: Actor,
  input: unknown,
): Promise<KardexReport> {
  const filter = inventoryFilter(actor, input);
  if (!filter.warehouse) return { warehouseChosen: false, sections: [] };
  const movements = await deps.inventory.movements({
    warehouseId: filter.warehouse,
    productId: filter.product,
    to: filter.to,
  });

  const sections = [...Map.groupBy(movements, (movement) => movement.presentation.id).values()]
    .map((own): KardexSection | null => {
      let balance = Quantity.zero();
      let opening = Quantity.zero();
      let entered = Quantity.zero();
      let left = Quantity.zero();
      const rows: KardexMovementRow[] = [];
      for (const movement of own) {
        const quantity = Quantity.parse(movement.quantity);
        balance = balance.add(quantity);
        if (filter.from !== undefined && movement.date < filter.from) {
          opening = balance;
          continue;
        }
        if (quantity.isPositive()) entered = entered.add(quantity);
        else left = left.add(quantity.negate());
        rows.push({ ...movement, balance: balance.toDecimalString() });
      }
      if (rows.length === 0) return null;
      return {
        presentation: own[0]!.presentation,
        opening: filter.from === undefined ? null : opening.toDecimalString(),
        movements: rows,
        totals: {
          in: entered.toDecimalString(),
          out: left.toDecimalString(),
          closing: balance.toDecimalString(),
        },
      };
    })
    .filter((section) => section !== null)
    .toSorted(
      (a, b) =>
        a.presentation.productName.localeCompare(b.presentation.productName, "es") ||
        a.presentation.code.localeCompare(b.presentation.code),
    );
  return { warehouseChosen: true, sections };
}

export type ExpiringLot = WarehouseStockRow & {
  status: ExpiryStatus;
  /** Days left until it expires; negative once it has. */
  days: number;
};

/** The groups report 11 shows, in this order; one without lots is left out. */
export const EXPIRY_GROUPS = ["expired", "30", "60", "90"] as const satisfies readonly ExpiryStatus[];

export type ExpiringLots = { groups: { status: ExpiryStatus; rows: ExpiringLot[] }[] };

/**
 * Report 11: lots already expired or expiring within 30, 60 or 90 days, per warehouse (proposal,
 * section 8), the soonest first. Lots without an expiry never show.
 */
export async function expiringLots(
  deps: InventoryReportDeps,
  actor: Actor,
  input: unknown,
): Promise<ExpiringLots> {
  const filter = inventoryFilter(actor, input);
  const [ofProduct, stock] = await Promise.all([
    productNarrower(deps, filter.product),
    deps.stock.warehouseStock({ warehouseId: filter.warehouse }),
  ]);
  const today = deps.today();
  const lots = stock.flatMap((row): ExpiringLot[] => {
    const status = expiryStatus(row.lot.expiresOn, today);
    if (status === null || !ofProduct(row.presentation)) return [];
    return [{ ...row, status, days: daysBetween(today, row.lot.expiresOn!) }];
  });
  const byStatus = Map.groupBy(lots, (lot) => lot.status);
  return {
    groups: EXPIRY_GROUPS.flatMap((status) => {
      const rows = (byStatus.get(status) ?? []).toSorted(
        (a, b) =>
          a.days - b.days ||
          a.warehouse.name.localeCompare(b.warehouse.name, "es") ||
          a.presentation.productName.localeCompare(b.presentation.productName, "es"),
      );
      return rows.length > 0 ? [{ status, rows }] : [];
    }),
  };
}
