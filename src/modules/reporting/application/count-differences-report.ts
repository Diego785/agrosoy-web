import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { Quantity } from "@/shared/domain/quantity";
import type { StockLot, StockPresentation } from "@/modules/inventory/application/inventory-ports";
import { measureDelivered, measureOf } from "@/modules/catalog/domain/product";
import type { InventoryReportDeps } from "./inventory-report-ports";
import { reportFilterFor } from "./report-filter";
import type { ReportNamed } from "./report-ports";

type CountHeader = {
  countId: string;
  countDate: string;
  warehouse: ReportNamed;
  countedByName: string | null;
};

/** A lot whose count didn't match the system: positive is a surplus, negative a shortage. */
export type CountDifferenceRow = CountHeader & {
  presentation: StockPresentation;
  lot: StockLot;
  system: string;
  counted: string;
  difference: string;
};

/** Shortages and surpluses in liters and kilos, so different presentations add up. */
export type DifferenceMeasures = {
  shortLiters: string;
  shortKilos: string;
  overLiters: string;
  overKilos: string;
};

export type CountSummaryRow = CountHeader &
  DifferenceMeasures & {
    /** Lots found short, and lots found over. */
    shortLots: number;
    overLots: number;
  };

export type CountDifferences = {
  /** A row per approved count, oldest first, those that matched included. */
  counts: CountSummaryRow[];
  /** The lots that didn't match, count by count. */
  lines: CountDifferenceRow[];
  totals: DifferenceMeasures & { shortLots: number; overLots: number };
};

/**
 * Report 12: what each approved count found short or over, per warehouse and whoever counted it,
 * over time. A warehouse's opening count is left out: what it found is the stock it started with,
 * not a difference (D51).
 */
export async function countDifferences(
  deps: InventoryReportDeps,
  actor: Actor,
  input: unknown,
): Promise<CountDifferences> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "inventory.view");
  const lines = await deps.inventory.countLines({
    warehouseId: filter.warehouse,
    productId: filter.product,
    from: filter.from,
    to: filter.to,
  });

  const differences: CountDifferenceRow[] = lines.flatMap((line) => {
    const system = Quantity.parse(line.system ?? "0");
    const counted = Quantity.parse(line.counted ?? "0");
    const difference = counted.subtract(system);
    if (difference.isZero()) return [];
    return [
      {
        countId: line.countId,
        countDate: line.countDate,
        warehouse: line.warehouse,
        countedByName: line.countedByName,
        presentation: line.presentation,
        lot: line.lot,
        system: system.toDecimalString(),
        counted: counted.toDecimalString(),
        difference: difference.toDecimalString(),
      },
    ];
  });

  const ofCount = Map.groupBy(differences, (row) => row.countId);
  const counts = [...Map.groupBy(lines, (line) => line.countId).values()].map((own): CountSummaryRow => {
    const { countId, countDate, warehouse, countedByName } = own[0]!;
    const found = ofCount.get(countId) ?? [];
    return {
      countId,
      countDate,
      warehouse,
      countedByName,
      shortLots: found.filter((row) => Quantity.parse(row.difference).isNegative()).length,
      overLots: found.filter((row) => Quantity.parse(row.difference).isPositive()).length,
      ...measures(found),
    };
  });
  return {
    counts,
    lines: differences,
    totals: {
      shortLots: counts.reduce((sum, row) => sum + row.shortLots, 0),
      overLots: counts.reduce((sum, row) => sum + row.overLots, 0),
      ...measures(differences),
    },
  };
}

/** Liters for liquids, kilos for solids; pieces have neither. */
function measures(rows: readonly CountDifferenceRow[]): DifferenceMeasures {
  const total = (sign: "short" | "over", measure: "l" | "kg") =>
    Quantity.sum(
      rows.flatMap((row) => {
        const difference = Quantity.parse(row.difference);
        const wanted = sign === "short" ? difference.isNegative() : difference.isPositive();
        if (!wanted || measureOf(row.presentation.unit) !== measure) return [];
        return [
          measureDelivered(
            {
              content: Quantity.parse(row.presentation.content),
              unit: row.presentation.unit,
              saleUnit: row.presentation.saleUnit,
            },
            sign === "short" ? difference.negate() : difference,
          ),
        ];
      }),
    ).toDecimalString();
  return {
    shortLiters: total("short", "l"),
    shortKilos: total("short", "kg"),
    overLiters: total("over", "l"),
    overKilos: total("over", "kg"),
  };
}
