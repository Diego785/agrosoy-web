import { inArray } from "drizzle-orm";
import { readInventorySettings } from "@/modules/inventory/application/inventory-settings";
import { postStock, reverseStock } from "@/modules/inventory/application/stock-service";
import { lotRecord } from "@/modules/inventory/domain/stock";
import {
  drizzleLotRepository,
  drizzleStockLedger,
} from "@/modules/inventory/infrastructure/drizzle-stock-ledger";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { lots } from "@/modules/inventory/infrastructure/inventory.tables";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { NoteStock } from "../application/note-ports";

/** What notes take from, and give back to, the inventory module (D54). */
export function inventoryNoteStock(executor: DbExecutor): NoteStock {
  const ledger = drizzleStockLedger(executor);
  const lotRepository = drizzleLotRepository(executor);
  return {
    async startsOn() {
      return (await readInventorySettings(drizzleSettingsStore(executor))).startsOn;
    },

    async activeWarehouse(id) {
      const warehouse = await drizzleWarehouseRepository(executor).findById(id);
      return warehouse?.isActive ? { id: warehouse.id, keeperId: warehouse.keeper?.id ?? null } : undefined;
    },

    async lotPresentations(lotIds) {
      if (lotIds.length === 0) return new Map();
      const rows = await executor
        .select({ id: lots.id, presentationId: lots.presentationId })
        .from(lots)
        .where(inArray(lots.id, [...lotIds]));
      return new Map(rows.map((row) => [row.id, row.presentationId]));
    },

    async unknownLot(presentationId, actorId) {
      return (await lotRepository.findOrCreate(lotRecord({ presentationId }), actorId)).id;
    },

    available: (location, lotId) => ledger.quantityAt(location, lotId),
    post: (postings, actorId) => postStock(ledger, postings, actorId),
    movements: (source) => ledger.movementsOf(source),
    reverse: (source, date, actorId, lotIds) => reverseStock(ledger, source, date, actorId, lotIds),
  };
}
