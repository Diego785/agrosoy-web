import type { ContentUnit, SaleUnit } from "@/modules/catalog/domain/product";
import type { Quantity } from "@/shared/domain/quantity";
import type { LotRecord, StockMovement, StockMovementKind, StockPosting, StockSource } from "../domain/stock";
import type { WarehouseRecord } from "../domain/warehouse";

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
}

export type Lot = { id: string; presentationId: string; code: string; expiresOn: string | null };

export interface LotRepository {
  /**
   * The presentation's lot with that code, created if it is new. A lot found without an expiry takes
   * the one given; one found with an expiry keeps it.
   */
  findOrCreate(lot: LotRecord, createdBy: string): Promise<Lot>;
  findById(id: string): Promise<Lot | undefined>;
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
  warehouseHasStock(warehouseId: string): Promise<boolean>;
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
  /** Set on the movements a void wrote. */
  isReversal: boolean;
  createdByName: string | null;
};

/** What the stock pages read. Only lots with something left are listed. */
export interface StockReader {
  warehouseStock(filter: { warehouseId?: string; text?: string }): Promise<WarehouseStockRow[]>;
  technicianStock(): Promise<TechnicianStockRow[]>;
  presentation(id: string): Promise<StockPresentation | undefined>;
  /** Every movement of the presentation's lots in the warehouse, oldest first. */
  kardex(warehouseId: string, presentationId: string): Promise<KardexMovement[]>;
}

/** A person who can keep a warehouse: keepers, and technicians, since a keeper often also sells. */
export type KeeperCandidate = { id: string; name: string };

/** Facts from other modules a warehouse needs. */
export interface InventoryLookups {
  activeZones(): Promise<{ id: string; name: string }[]>;
  isActiveZone(id: string): Promise<boolean>;
  keeperCandidates(): Promise<KeeperCandidate[]>;
  isKeeperCandidate(userId: string): Promise<boolean>;
}
