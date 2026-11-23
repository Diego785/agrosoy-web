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

/** A person who can keep a warehouse: keepers, and technicians, since a keeper often also sells. */
export type KeeperCandidate = { id: string; name: string };

/** Facts from other modules a warehouse needs. */
export interface InventoryLookups {
  activeZones(): Promise<{ id: string; name: string }[]>;
  isActiveZone(id: string): Promise<boolean>;
  keeperCandidates(): Promise<KeeperCandidate[]>;
  isKeeperCandidate(userId: string): Promise<boolean>;
}
