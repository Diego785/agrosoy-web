import { quantityUnitLabel } from "@/modules/catalog/presentation/catalog-labels";
import type { StockPresentation } from "@/modules/inventory/application/inventory-ports";
import type { ExpiryStatus } from "@/modules/inventory/domain/stock";
import { MOVEMENT_KIND_LABELS } from "@/modules/inventory/presentation/stock-labels";
import type { CountDifferences, DifferenceMeasures } from "../application/count-differences-report";
import type { ReportMovement } from "../application/inventory-report-ports";
import type { PurchasesReport, SupplierPurchases } from "../application/purchases-report";
import type { ReportFilter } from "../application/report-filter";
import type { ExpiringLots, KardexReport, StockReport } from "../application/stock-reports";
import {
  noteNumberText,
  periodText,
  stockPresentationText,
  totalsRow,
  withoutChosen,
} from "./report-columns";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

// Keys avoid the filters' names ("from", "to", "technician"…): `withoutChosen` drops a column keyed
// like a filter that is set, and a technician's own filter is always set (D62).

const LOT_COLUMNS: ReportColumn[] = [
  { key: "presentation", label: "Producto", kind: "text" },
  { key: "lot", label: "Lote", kind: "text" },
];

const QUANTITY_COLUMNS: ReportColumn[] = [
  { key: "quantity", label: "Cantidad", kind: "quantity" },
  { key: "unit", label: "Unidad", kind: "text" },
];

function lotCells(row: { presentation: StockPresentation; lot: { code: string } }): ReportRow {
  return { presentation: stockPresentationText(row.presentation), lot: row.lot.code };
}

function quantityCells(row: { presentation: StockPresentation; quantity: string }): ReportRow {
  return { quantity: row.quantity, unit: quantityUnitLabel(row.presentation) };
}

const DIRECTION_LABELS = { out: "Retiro", back: "Devolución al almacén" } as const;

/** Report 9: a table per warehouse, then what travels, what technicians hold and what waits. */
export function stockSections(report: StockReport, filter: ReportFilter): ReportSection[] {
  const warehouses = report.warehouses.map(({ warehouse, rows }): ReportSection => ({
    title: warehouse.name,
    columns: [...LOT_COLUMNS, { key: "expiresOn", label: "Vence", kind: "date" }, ...QUANTITY_COLUMNS],
    rows: rows.map((row) => ({ ...lotCells(row), expiresOn: row.lot.expiresOn, ...quantityCells(row) })),
  }));
  const inTransit: ReportSection = {
    title: "En tránsito",
    columns: [
      { key: "shippedOn", label: "Salió", kind: "date" },
      { key: "fromWarehouse", label: "De", kind: "text" },
      { key: "toWarehouse", label: "A", kind: "text" },
      ...LOT_COLUMNS,
      ...QUANTITY_COLUMNS,
    ],
    rows: report.inTransit.map((row) => ({
      shippedOn: row.shippedOn,
      fromWarehouse: row.from.name,
      toWarehouse: row.to.name,
      ...lotCells(row),
      ...quantityCells(row),
    })),
  };
  const technicians: ReportSection = {
    title: "En poder de técnicos",
    columns: [
      { key: "holder", label: "Técnico", kind: "text" },
      ...LOT_COLUMNS,
      { key: "expiresOn", label: "Vence", kind: "date" },
      { key: "since", label: "Desde", kind: "date" },
      ...QUANTITY_COLUMNS,
    ],
    rows: report.technicians.map((row) => ({
      holder: row.technician.name,
      ...lotCells(row),
      expiresOn: row.lot.expiresOn,
      since: row.since || null,
      ...quantityCells(row),
    })),
  };
  const unconfirmed: ReportSection = {
    title: "Retiros por confirmar",
    columns: withoutChosen(
      [
        { key: "date", label: "Fecha", kind: "date" },
        { key: "warehouse", label: "Almacén", kind: "text" },
        { key: "holder", label: "Técnico", kind: "text" },
        { key: "direction", label: "Tipo", kind: "text" },
        ...LOT_COLUMNS,
        ...QUANTITY_COLUMNS,
      ],
      filter,
    ),
    rows: report.unconfirmed.map((line) => ({
      date: line.withdrawalDate,
      warehouse: line.warehouse.name,
      holder: line.technician.name,
      direction: DIRECTION_LABELS[line.direction],
      ...lotCells(line),
      ...quantityCells(line),
    })),
  };
  return [...warehouses, inTransit, technicians, unconfirmed].filter((section) => section.rows.length > 0);
}

/** Where a movement's stock came from or went, as its document says. */
function documentText(movement: ReportMovement): string | null {
  const document = movement.document;
  switch (movement.source.type) {
    case "delivery_note": {
      const number = noteNumberText({ number: document.noteNumber, sheetNumber: document.sheetNumber });
      return [number && `Boleta ${number}`, document.customerName].filter(Boolean).join(" · ") || null;
    }
    case "purchase":
      return (
        [document.supplierName, document.invoiceNumber && `Factura ${document.invoiceNumber}`]
          .filter(Boolean)
          .join(" · ") || null
      );
    case "warehouse_transfer":
      return movement.kind === "transfer_out"
        ? document.toWarehouseName && `A ${document.toWarehouseName}`
        : document.fromWarehouseName && `De ${document.fromWarehouseName}`;
    case "withdrawal":
      return document.technicianName;
    case "stock_count":
      return "Conteo";
  }
}

const KARDEX_COLUMNS: ReportColumn[] = [
  { key: "date", label: "Fecha", kind: "date" },
  { key: "movement", label: "Movimiento", kind: "text" },
  { key: "document", label: "Documento", kind: "text" },
  { key: "lot", label: "Lote", kind: "text" },
  { key: "entered", label: "Entrada", kind: "quantity" },
  { key: "left", label: "Salida", kind: "quantity" },
  { key: "balance", label: "Saldo", kind: "quantity" },
  { key: "createdBy", label: "Registró", kind: "text" },
];

/** Report 10: a table per presentation, opening with the balance it had before the dates chosen. */
export function kardexSections(report: KardexReport): ReportSection[] {
  return report.sections.map((section) => ({
    title: `${stockPresentationText(section.presentation)} (${quantityUnitLabel(section.presentation)})`,
    columns: KARDEX_COLUMNS,
    rows: [
      ...(section.opening === null
        ? []
        : [{ movement: "Saldo anterior", balance: section.opening } satisfies ReportRow]),
      ...section.movements.map((movement) => {
        const positive = !movement.quantity.startsWith("-");
        return {
          date: movement.date,
          movement: `${MOVEMENT_KIND_LABELS[movement.kind]}${movement.isCorrection ? " (corrección)" : movement.isReversal ? " (anulación)" : ""}`,
          document: documentText(movement),
          lot: movement.lot.code,
          entered: positive ? movement.quantity : null,
          left: positive ? null : movement.quantity.slice(1),
          balance: movement.balance,
          createdBy: movement.createdByName,
        };
      }),
    ],
    totals: {
      movement: "Total",
      entered: section.totals.in,
      left: section.totals.out,
      balance: section.totals.closing,
    },
  }));
}

const EXPIRY_TITLES: Record<ExpiryStatus, string> = {
  expired: "Vencidos",
  "30": "Vencen en 30 días",
  "60": "Vencen de 31 a 60 días",
  "90": "Vencen de 61 a 90 días",
};

/** Report 11: expired lots first, then those expiring within 30, 60 and 90 days. */
export function expiringSections(report: ExpiringLots, filter: ReportFilter): ReportSection[] {
  return report.groups.map(({ status, rows }) => ({
    title: `${EXPIRY_TITLES[status]} (${rows.length})`,
    columns: withoutChosen(
      [
        { key: "warehouse", label: "Almacén", kind: "text" },
        ...LOT_COLUMNS,
        { key: "expiresOn", label: "Vence", kind: "date" },
        { key: "days", label: status === "expired" ? "Días vencido" : "Días", kind: "integer" },
        ...QUANTITY_COLUMNS,
      ],
      filter,
    ),
    rows: rows.map((row) => ({
      warehouse: row.warehouse.name,
      ...lotCells(row),
      expiresOn: row.lot.expiresOn,
      days: Math.abs(row.days),
      ...quantityCells(row),
    })),
  }));
}

const MEASURE_COLUMNS: ReportColumn[] = [
  { key: "shortLiters", label: "Faltante L", kind: "quantity" },
  { key: "shortKilos", label: "Faltante kg", kind: "quantity" },
  { key: "overLiters", label: "Sobrante L", kind: "quantity" },
  { key: "overKilos", label: "Sobrante kg", kind: "quantity" },
];

function measureCells(row: DifferenceMeasures): ReportRow {
  return {
    shortLiters: row.shortLiters,
    shortKilos: row.shortKilos,
    overLiters: row.overLiters,
    overKilos: row.overKilos,
  };
}

/** Report 12: a row per count with its shortages and surpluses, then each lot that didn't match. */
export function countDifferencesSections(report: CountDifferences, filter: ReportFilter): ReportSection[] {
  const header: ReportColumn[] = [
    { key: "date", label: "Fecha", kind: "date" },
    { key: "warehouse", label: "Almacén", kind: "text" },
    { key: "countedBy", label: "Contó", kind: "text" },
  ];
  const countColumns = withoutChosen(
    [
      ...header,
      { key: "shortLots", label: "Lotes con faltante", kind: "integer" },
      { key: "overLots", label: "Lotes con sobrante", kind: "integer" },
      ...MEASURE_COLUMNS,
    ],
    filter,
  );
  const counts: ReportSection = {
    title: "Por conteo",
    columns: countColumns,
    rows: report.counts.map((row) => ({
      date: row.countDate,
      warehouse: row.warehouse.name,
      countedBy: row.countedByName,
      shortLots: row.shortLots,
      overLots: row.overLots,
      ...measureCells(row),
    })),
    totals:
      report.counts.length > 1
        ? totalsRow(countColumns, {
            shortLots: report.totals.shortLots,
            overLots: report.totals.overLots,
            ...measureCells(report.totals),
          })
        : undefined,
  };
  const lines: ReportSection = {
    title: "Diferencias por lote",
    columns: withoutChosen(
      [
        ...header,
        ...LOT_COLUMNS,
        { key: "system", label: "Antes del conteo", kind: "quantity" },
        { key: "counted", label: "Contado", kind: "quantity" },
        { key: "difference", label: "Diferencia", kind: "quantity" },
        { key: "unit", label: "Unidad", kind: "text" },
      ],
      filter,
    ),
    rows: report.lines.map((row) => ({
      date: row.countDate,
      warehouse: row.warehouse.name,
      countedBy: row.countedByName,
      ...lotCells(row),
      system: row.system,
      counted: row.counted,
      difference: row.difference,
      unit: quantityUnitLabel(row.presentation),
    })),
  };
  return [counts, lines].filter((section) => section.rows.length > 0);
}

const TERMS_LABELS = { cash: "Contado", credit: "Crédito" } as const;

/** Report 13: per supplier, each product's cost by period and supplier, then every line. */
export function purchasesSections(report: PurchasesReport, filter: ReportFilter): ReportSection[] {
  const supplierColumns = withoutChosen(
    [
      { key: "supplier", label: "Proveedor", kind: "text" },
      { key: "purchases", label: "Compras", kind: "integer" },
      { key: "cash", label: "Contado US$", kind: "money" },
      { key: "credit", label: "Crédito US$", kind: "money" },
      { key: "total", label: "Total US$", kind: "money" },
    ],
    filter,
  );
  const figures = (row: Omit<SupplierPurchases, "supplier">): ReportRow => ({
    purchases: row.purchases,
    cash: row.cash,
    credit: row.credit,
    total: row.total,
  });
  const suppliers: ReportSection = {
    title: "Por proveedor",
    columns: supplierColumns,
    rows: report.suppliers.map((row) => ({ supplier: row.supplier.name, ...figures(row) })),
    totals: report.suppliers.length > 1 ? totalsRow(supplierColumns, figures(report.totals)) : undefined,
  };
  const costs: ReportSection = {
    title: "Costo por producto",
    columns: withoutChosen(
      [
        { key: "presentation", label: "Producto", kind: "text" },
        { key: "periodStart", label: "Período", kind: "text" },
        { key: "supplier", label: "Proveedor", kind: "text" },
        ...QUANTITY_COLUMNS,
        { key: "average", label: "Costo promedio", kind: "price" },
        { key: "lowest", label: "Mínimo", kind: "price" },
        { key: "highest", label: "Máximo", kind: "price" },
        { key: "total", label: "Total US$", kind: "money" },
      ],
      filter,
    ),
    rows: report.costs.map((row) => ({
      presentation: stockPresentationText(row.presentation),
      periodStart: periodText(row.periodStart, report.period),
      supplier: row.supplier.name,
      ...quantityCells(row),
      average: row.average,
      lowest: row.lowest,
      highest: row.highest,
      total: row.total,
    })),
  };
  const lineColumns = withoutChosen(
    [
      { key: "date", label: "Fecha", kind: "date" },
      { key: "supplier", label: "Proveedor", kind: "text" },
      { key: "warehouse", label: "Almacén", kind: "text" },
      { key: "invoice", label: "Factura", kind: "text" },
      { key: "terms", label: "Pago", kind: "text" },
      ...LOT_COLUMNS,
      ...QUANTITY_COLUMNS,
      { key: "unitPrice", label: "Precio unitario", kind: "price" },
      { key: "total", label: "Total US$", kind: "money" },
    ],
    filter,
  );
  const lines: ReportSection = {
    title: "Compras",
    columns: lineColumns,
    rows: report.lines.map((line) => ({
      date: line.purchaseDate,
      supplier: line.supplier.name,
      warehouse: line.warehouse.name,
      invoice: line.invoiceNumber,
      terms: TERMS_LABELS[line.terms],
      ...lotCells(line),
      ...quantityCells(line),
      unitPrice: line.unitPrice,
      total: line.total,
    })),
    totals: report.lines.length > 1 ? totalsRow(lineColumns, { total: report.totals.total }) : undefined,
  };
  return [suppliers, costs, lines].filter((section) => section.rows.length > 0);
}
