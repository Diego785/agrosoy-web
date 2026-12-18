import type {
  StockPresentation,
  StockLot,
  StockReader,
} from "@/modules/inventory/application/inventory-ports";
import type { PurchaseTerms } from "@/modules/inventory/domain/purchase";
import type { StockMovementKind, StockSource } from "@/modules/inventory/domain/stock";
import type { WithdrawalDirection } from "@/modules/inventory/domain/withdrawal";
import type { ReportNamed } from "./report-ports";

/** A line of a withdrawal the warehouse's keeper hasn't confirmed yet (D44). */
export type UnconfirmedWithdrawalLine = {
  withdrawalId: string;
  withdrawalDate: string;
  direction: WithdrawalDirection;
  warehouse: ReportNamed;
  technician: ReportNamed;
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
};

/** A movement of a warehouse's kardex, with what its document says about where stock came or went. */
export type ReportMovement = {
  date: string;
  kind: StockMovementKind;
  presentation: StockPresentation;
  lot: StockLot;
  /** Signed: positive brings stock in. */
  quantity: string;
  source: StockSource;
  isReversal: boolean;
  /** A reversal whose note still stands: a correction wrote it (D69). */
  isCorrection: boolean;
  createdByName: string | null;
  /** Filled for the document the movement comes from; the rest stay null. */
  document: {
    noteNumber: number | null;
    sheetNumber: number | null;
    customerName: string | null;
    supplierName: string | null;
    invoiceNumber: string | null;
    fromWarehouseName: string | null;
    toWarehouseName: string | null;
    technicianName: string | null;
  };
};

/** A lot of an approved count, with what the keeper found and what the system held (D51). */
export type ReportCountLine = {
  countId: string;
  countDate: string;
  warehouse: ReportNamed;
  /** Who finished the count: the keeper, or administration for them. */
  countedByName: string | null;
  presentation: StockPresentation;
  lot: StockLot;
  /** Null for a lot the system held that nobody counted. */
  counted: string | null;
  system: string | null;
};

/** A line of a confirmed purchase (M9). */
export type ReportPurchaseLine = {
  purchaseId: string;
  purchaseDate: string;
  supplier: ReportNamed;
  warehouse: ReportNamed;
  terms: PurchaseTerms;
  invoiceNumber: string | null;
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
  /** US$ per sale unit. */
  unitPrice: string;
  total: string;
};

/** What inventory and purchasing reports read besides the stock pages' queries. */
export interface InventoryReportReader {
  /** The presentations of a product, to narrow the stock pages' rows to it. */
  presentationIds(productId: string): Promise<string[]>;
  /** Oldest first. */
  unconfirmedWithdrawalLines(filter: { warehouseId?: string }): Promise<UnconfirmedWithdrawalLine[]>;
  /** A warehouse's movements up to a day, oldest first, in the order they were written. */
  movements(filter: { warehouseId: string; productId?: string; to?: string }): Promise<ReportMovement[]>;
  /** Lines of approved counts that weren't a warehouse's opening count, oldest count first. */
  countLines(filter: {
    warehouseId?: string;
    productId?: string;
    from?: string;
    to?: string;
  }): Promise<ReportCountLine[]>;
  /** Lines of confirmed purchases, oldest first. */
  purchaseLines(filter: {
    supplierId?: string;
    productId?: string;
    warehouseId?: string;
    from?: string;
    to?: string;
  }): Promise<ReportPurchaseLine[]>;
}

export type InventoryReportDeps = {
  /** Week 4's stock queries: what each warehouse and technician holds, and what travels. */
  stock: StockReader;
  inventory: InventoryReportReader;
  /** Today's business date in Bolivia, for how close each lot is to expiring. */
  today: () => string;
};
