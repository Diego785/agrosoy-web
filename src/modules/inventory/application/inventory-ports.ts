import type { ContentUnit, SaleUnit } from "@/modules/catalog/domain/product";
import type { ExchangeRate } from "@/shared/domain/exchange-rate";
import type { Money } from "@/shared/domain/money";
import type { Quantity } from "@/shared/domain/quantity";
import type { CountStatus } from "../domain/count";
import type { PurchaseLine, PurchaseStatus, PurchaseTerms, SupplierRecord } from "../domain/purchase";
import type {
  LotRecord,
  StockLocation,
  StockMovement,
  StockMovementKind,
  StockPosting,
  StockSource,
} from "../domain/stock";
import type { TransferStatus } from "../domain/transfer";
import type { WarehouseRecord } from "../domain/warehouse";
import type { WithdrawalDirection, WithdrawalStatus } from "../domain/withdrawal";

export type Warehouse = {
  id: string;
  name: string;
  zone: { id: string; name: string; isActive: boolean } | null;
  keeper: { id: string; name: string; isActive: boolean } | null;
  isActive: boolean;
};

export interface WarehouseRepository {
  /** Throws DomainError "DUPLICATE" (field "name") when another warehouse has that name. */
  insert(warehouse: WarehouseRecord): Promise<{ id: string }>;
  /** Same duplicate rule; NOT_FOUND when missing. */
  update(id: string, warehouse: WarehouseRecord): Promise<void>;
  /** NOT_FOUND when missing. */
  setActive(id: string, active: boolean): Promise<void>;
  findById(id: string): Promise<Warehouse | undefined>;
  /** Active ones first, then by name. */
  list(): Promise<Warehouse[]>;
  /** The date of its approved opening count, or null while it has none (D51). */
  openingDate(id: string): Promise<string | null>;
}

export type Lot = { id: string; presentationId: string; code: string; expiresOn: string | null };

export interface LotRepository {
  /**
   * The presentation's lot with that code, created if it is new. A lot found without an expiry takes
   * the one given; one found with an expiry keeps it.
   */
  findOrCreate(lot: LotRecord, createdBy: string): Promise<Lot>;
  findById(id: string): Promise<Lot | undefined>;
  /** Replaces the expiry, for one typed wrong (D71). */
  setExpiry(id: string, expiresOn: string | null): Promise<void>;
}

/** The kardex and the balances it keeps (D6, D7). The database rejects edits to the kardex. */
export interface StockLedger {
  /**
   * Writes the movements and moves each location's balance in one go. INSUFFICIENT_STOCK, with
   * nothing written, when a balance would go below zero.
   */
  append(postings: readonly StockPosting[], createdBy: string): Promise<void>;
  movementsOf(source: StockSource): Promise<StockMovement[]>;
  /** What a warehouse holds of a lot now. */
  warehouseQuantity(warehouseId: string, lotId: string): Promise<Quantity>;
  /** What a warehouse, or a technician, holds of a lot now. */
  quantityAt(location: StockLocation, lotId: string): Promise<Quantity>;
  warehouseHasStock(warehouseId: string): Promise<boolean>;
  /** Every lot the warehouse holds now, leaving out the ones at zero. */
  warehouseBalances(
    warehouseId: string,
  ): Promise<{ lotId: string; presentationId: string; quantity: Quantity }[]>;
}

/** A presentation as stock pages name it: "001 · Fulvin 40-22 · 20 L", counted in its sale unit (D52). */
export type StockPresentation = {
  id: string;
  code: string;
  productName: string;
  content: string;
  unit: ContentUnit;
  saleUnit: SaleUnit;
};

export type StockLot = { id: string; code: string; expiresOn: string | null };

/** What a warehouse holds of a lot. */
export type WarehouseStockRow = {
  warehouse: { id: string; name: string };
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
};

/** What a technician holds of a lot after a withdrawal (D44). */
export type TechnicianStockRow = {
  technician: { id: string; name: string };
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
};

/** A line of a kardex, as its page shows it. */
export type KardexMovement = {
  id: string;
  date: string;
  kind: StockMovementKind;
  lot: { id: string; code: string };
  quantity: string;
  source: StockSource;
  /** Set on the movements a void, or a note's correction, wrote. */
  isReversal: boolean;
  /** A reversal whose note still stands: a correction gave that back (D69), not a void. */
  isCorrection: boolean;
  createdByName: string | null;
};

/** A movement of what a technician holds; a delivery names its note and customer (D44). */
export type TechnicianMovement = Omit<KardexMovement, "lot"> & {
  presentation: StockPresentation;
  lot: StockLot;
  note: { number: number | null; customerName: string } | null;
};

/** A lot shipped from one warehouse to another and not received yet. */
export type InTransitRow = {
  transferId: string;
  shippedOn: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  presentation: StockPresentation;
  lot: StockLot;
  quantity: string;
};

/** What the stock pages read. Only lots with something left are listed. */
export interface StockReader {
  warehouseStock(filter: { warehouseId?: string; text?: string }): Promise<WarehouseStockRow[]>;
  technicianStock(): Promise<TechnicianStockRow[]>;
  /** Lines of transfers still in transit, oldest first. */
  inTransit(): Promise<InTransitRow[]>;
  presentation(id: string): Promise<StockPresentation | undefined>;
  /** Every movement of the presentation's lots in the warehouse, oldest first. */
  kardex(warehouseId: string, presentationId: string): Promise<KardexMovement[]>;
  /** Every movement of what the technician held, oldest first. */
  technicianKardex(technicianId: string): Promise<TechnicianMovement[]>;
  /** Any user who can hold stock; undefined when there is none with that id. */
  technician(id: string): Promise<{ id: string; name: string } | undefined>;
}

/** A lot in a count, as its page shows it. */
export type CountLineView = {
  id: string;
  presentation: StockPresentation;
  lot: StockLot;
  /** Null for a lot the system held that the keeper didn't count. */
  counted: string | null;
  /** What the system held when the keeper finished; null while the count is open, and for the keeper. */
  system: string | null;
};

export type CountView = {
  id: string;
  warehouse: { id: string; name: string; keeperId: string | null };
  countDate: string;
  status: CountStatus;
  /** Approved as its warehouse's opening stock, or open or waiting while the warehouse has none approved. */
  isOpening: boolean;
  /** Why administration approved or cancelled it. */
  reason: string | null;
  openedByName: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
  /** The products a partial count covers; empty when it covers the whole warehouse. */
  products: StockPresentation[];
  lines: CountLineView[];
};

export type CountListItem = Omit<CountView, "lines" | "reason" | "products"> & {
  lineCount: number;
  partial: boolean;
};

export interface CountRepository {
  insert(
    count: { warehouseId: string; countDate: string; presentationIds: readonly string[] },
    openedBy: string,
  ): Promise<{ id: string }>;
  findById(id: string): Promise<CountView | undefined>;
  /** Newest first. */
  list(): Promise<CountListItem[]>;
  /** The warehouse's count still open or waiting for approval, if any. */
  activeIn(warehouseId: string): Promise<{ id: string } | undefined>;
  hasApproved(warehouseId: string): Promise<boolean>;
  /** The warehouses with an approved count: the ones a partial count can be opened in. */
  warehousesWithOpening(): Promise<string[]>;
  /** Sets what the keeper counted of a lot, adding the lot to the count if it is new. */
  saveLine(countId: string, lotId: string, counted: Quantity, enteredBy: string): Promise<void>;
  /** NOT_FOUND when the line isn't in the count. */
  removeLine(countId: string, lineId: string): Promise<void>;
  /** What the system held of each lot when the keeper finished; lots not counted get a line too. */
  saveSystemQuantities(
    countId: string,
    held: readonly { lotId: string; quantity: Quantity }[],
  ): Promise<void>;
  /** Back to counting: system figures cleared, and the lines nobody counted gone. */
  clearSystemQuantities(countId: string): Promise<void>;
  /** Moves the count on; INVALID_STATE when it isn't in `from` any more (someone moved it first). */
  setStatus(
    countId: string,
    from: CountStatus,
    to: CountStatus,
    change: { actorId: string; reason?: string; isOpening?: boolean },
  ): Promise<void>;
}

/** A withdrawal (D44), as its page shows it. */
export type WithdrawalView = {
  id: string;
  direction: WithdrawalDirection;
  status: WithdrawalStatus;
  withdrawalDate: string;
  warehouse: { id: string; name: string; keeperId: string | null };
  technician: { id: string; name: string };
  observations: string | null;
  recordedBy: string;
  recordedByName: string | null;
  confirmed: { at: Date; byName: string | null } | null;
  voided: { at: Date; byName: string | null; reason: string } | null;
  lines: { id: string; presentation: StockPresentation; lot: StockLot; quantity: string }[];
};

export type WithdrawalListItem = Omit<WithdrawalView, "lines" | "observations"> & { lineCount: number };

export type WithdrawalRecord = {
  direction: WithdrawalDirection;
  warehouseId: string;
  technicianId: string;
  withdrawalDate: string;
  observations: string | null;
  lines: { lotId: string; quantity: Quantity }[];
};

export interface WithdrawalRepository {
  insert(withdrawal: WithdrawalRecord, recordedBy: string): Promise<{ id: string }>;
  findById(id: string): Promise<WithdrawalView | undefined>;
  /** Newest first; unconfirmed ones first when asked for them alone. */
  list(filter: { status?: WithdrawalStatus }): Promise<WithdrawalListItem[]>;
  /** Recorded → confirmed. INVALID_STATE when it isn't recorded any more. */
  markConfirmed(id: string, actorId: string): Promise<void>;
  /** Recorded or confirmed → voided. INVALID_STATE when it was voided already. */
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
}

/** A warehouse transfer, as its page shows it. */
export type TransferView = {
  id: string;
  status: TransferStatus;
  shippedOn: string;
  receivedOn: string | null;
  from: { id: string; name: string; keeperId: string | null };
  to: { id: string; name: string; keeperId: string | null };
  observations: string | null;
  /** What the destination said about what didn't arrive. */
  receiptNote: string | null;
  shippedByName: string | null;
  receivedByName: string | null;
  voided: { at: Date; byName: string | null; reason: string } | null;
  lines: {
    id: string;
    presentation: StockPresentation;
    lot: StockLot;
    quantity: string;
    /** Null until it is received. */
    received: string | null;
  }[];
};

export type TransferListItem = Omit<TransferView, "lines" | "observations" | "receiptNote"> & {
  lineCount: number;
  /** Some line arrived short. */
  hasDifferences: boolean;
};

export type TransferRecord = {
  fromWarehouseId: string;
  toWarehouseId: string;
  shippedOn: string;
  observations: string | null;
  lines: { lotId: string; quantity: Quantity }[];
};

export interface TransferRepository {
  insert(transfer: TransferRecord, shippedBy: string): Promise<{ id: string }>;
  findById(id: string): Promise<TransferView | undefined>;
  /** Newest first. */
  list(filter: { status?: TransferStatus }): Promise<TransferListItem[]>;
  /** In transit → received, with what arrived of each line. INVALID_STATE when it isn't in transit. */
  markReceived(
    id: string,
    receipt: { receivedOn: string; note: string | null; received: ReadonlyMap<string, Quantity> },
    actorId: string,
  ): Promise<void>;
  /** In transit → voided. INVALID_STATE when it isn't in transit. */
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
}

export type Supplier = {
  id: string;
  name: string;
  taxId: string | null;
  phone: string | null;
  contact: string | null;
  isActive: boolean;
};

export interface SupplierRepository {
  /** Throws DomainError "DUPLICATE" (field "name") when another supplier has that name. */
  insert(supplier: SupplierRecord): Promise<{ id: string }>;
  /** Same duplicate rule; NOT_FOUND when missing. */
  update(id: string, supplier: SupplierRecord): Promise<void>;
  /** NOT_FOUND when missing. */
  setActive(id: string, active: boolean): Promise<void>;
  findById(id: string): Promise<Supplier | undefined>;
  /** Active ones first, then by name. */
  list(): Promise<Supplier[]>;
}

/** A purchase (M9), as its page shows it. */
export type PurchaseView = {
  id: string;
  status: PurchaseStatus;
  purchaseDate: string;
  supplier: { id: string; name: string };
  warehouse: { id: string; name: string };
  terms: PurchaseTerms;
  exchangeRate: string;
  invoiceNumber: string | null;
  observations: string | null;
  total: string;
  createdByName: string | null;
  voided: { at: Date; byName: string | null; reason: string } | null;
  lines: {
    id: string;
    presentation: StockPresentation;
    lot: StockLot;
    quantity: string;
    unitPrice: string;
    total: string;
  }[];
};

export type PurchaseListItem = Omit<PurchaseView, "lines" | "observations">;

export type PurchaseRecord = {
  supplierId: string;
  warehouseId: string;
  purchaseDate: string;
  terms: PurchaseTerms;
  exchangeRate: ExchangeRate;
  invoiceNumber: string | null;
  observations: string | null;
  lines: PurchaseLine[];
  total: Money;
};

/** Filters for the purchase history: compares costs by supplier, product and period (proposal, M9). */
export type PurchaseQuery = {
  supplierId?: string;
  presentationId?: string;
  from?: string;
  to?: string;
};

export interface PurchaseRepository {
  insert(purchase: PurchaseRecord, createdBy: string): Promise<{ id: string }>;
  findById(id: string): Promise<PurchaseView | undefined>;
  /** Newest first. */
  list(query: PurchaseQuery): Promise<PurchaseListItem[]>;
  /** Confirmed → voided. INVALID_STATE when it was voided already. */
  markVoided(id: string, reason: string, actorId: string): Promise<void>;
}

/** A person who can keep a warehouse: keepers, and technicians, since a keeper often also sells. */
export type KeeperCandidate = { id: string; name: string };

/** Facts from other modules a warehouse needs. */
/** A warehouse's minimum of a presentation, with what all its lots hold now (D58). */
export type StockMinimumRow = {
  warehouse: { id: string; name: string; keeperId: string | null };
  presentation: StockPresentation;
  minimum: string;
  held: string;
};

export interface StockMinimumRepository {
  /** Null removes the minimum. */
  set(warehouseId: string, presentationId: string, minimum: Quantity | null, actorId: string): Promise<void>;
  /** By warehouse, then product. */
  list(filter: { warehouseId?: string }): Promise<StockMinimumRow[]>;
}

export interface InventoryLookups {
  /** Active presentations of active products, for a count or a purchase to choose from. */
  presentationOptions(): Promise<StockPresentation[]>;
  isActivePresentation(id: string): Promise<boolean>;
  activeZones(): Promise<{ id: string; name: string }[]>;
  isActiveZone(id: string): Promise<boolean>;
  keeperCandidates(): Promise<KeeperCandidate[]>;
  isKeeperCandidate(userId: string): Promise<boolean>;
}
