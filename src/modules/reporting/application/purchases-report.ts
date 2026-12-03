import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import type { StockPresentation } from "@/modules/inventory/application/inventory-ports";
import { periodStart, type Period } from "../domain/period";
import type { InventoryReportDeps, ReportPurchaseLine } from "./inventory-report-ports";
import { reportFilterFor } from "./report-filter";
import type { ReportNamed } from "./report-ports";

export type SupplierPurchases = {
  supplier: ReportNamed;
  purchases: number;
  /** US$, by the purchase's terms. */
  cash: string;
  credit: string;
  total: string;
};

/** What a presentation cost from a supplier in a period. */
export type ProductCost = {
  presentation: StockPresentation;
  periodStart: string;
  supplier: ReportNamed;
  quantity: string;
  /** The total over the quantity, to four decimals. */
  average: string;
  lowest: string;
  highest: string;
  total: string;
};

export type PurchasesReport = {
  period: Period;
  suppliers: SupplierPurchases[];
  costs: ProductCost[];
  lines: ReportPurchaseLine[];
  totals: Omit<SupplierPurchases, "supplier">;
};

/**
 * Report 13: what was bought from each supplier, what each presentation cost from each supplier in
 * each period, and every line (proposal, M9). Voided purchases don't count; with a product chosen,
 * only its lines do.
 */
export async function purchasesReport(
  deps: InventoryReportDeps,
  actor: Actor,
  input: unknown,
): Promise<PurchasesReport> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "purchases.manage");
  const period = filter.period ?? "month";
  const lines = await deps.inventory.purchaseLines({
    supplierId: filter.supplier,
    productId: filter.product,
    warehouseId: filter.warehouse,
    from: filter.from,
    to: filter.to,
  });

  const suppliers = [...Map.groupBy(lines, (line) => line.supplier.id).values()]
    .map((own) => ({ supplier: own[0]!.supplier, ...purchaseFigures(own) }))
    .toSorted((a, b) => a.supplier.name.localeCompare(b.supplier.name, "es"));

  const costs = [
    ...Map.groupBy(
      lines,
      (line) => `${line.presentation.id}|${periodStart(line.purchaseDate, period)}|${line.supplier.id}`,
    ).values(),
  ]
    .map((own): ProductCost => {
      const first = own[0]!;
      const quantity = Quantity.sum(own.map((line) => Quantity.parse(line.quantity)));
      const total = Money.sum(own.map((line) => Money.parse(line.total)));
      const prices = own.map((line) => Money.parse(line.unitPrice)).toSorted((a, b) => a.compare(b));
      return {
        presentation: first.presentation,
        periodStart: periodStart(first.purchaseDate, period),
        supplier: first.supplier,
        quantity: quantity.toDecimalString(),
        average: UnitPrice.average(total, quantity).toDecimalString(),
        lowest: prices[0]!.toDecimalString(),
        highest: prices.at(-1)!.toDecimalString(),
        total: total.toDecimalString(),
      };
    })
    .toSorted(
      (a, b) =>
        a.presentation.productName.localeCompare(b.presentation.productName, "es") ||
        a.presentation.code.localeCompare(b.presentation.code) ||
        a.periodStart.localeCompare(b.periodStart) ||
        a.supplier.name.localeCompare(b.supplier.name, "es"),
    );

  return { period, suppliers, costs, lines, totals: purchaseFigures(lines) };
}

function purchaseFigures(lines: readonly ReportPurchaseLine[]): Omit<SupplierPurchases, "supplier"> {
  const sum = (own: readonly ReportPurchaseLine[]) => Money.sum(own.map((line) => Money.parse(line.total)));
  return {
    purchases: new Set(lines.map((line) => line.purchaseId)).size,
    cash: sum(lines.filter((line) => line.terms === "cash")).toDecimalString(),
    credit: sum(lines.filter((line) => line.terms === "credit")).toDecimalString(),
    total: sum(lines).toDecimalString(),
  };
}
