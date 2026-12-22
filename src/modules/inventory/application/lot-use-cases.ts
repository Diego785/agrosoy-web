import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import type { LotRepository, StockReader } from "./inventory-ports";
import { lotExpirySchema } from "./inventory-schemas";

export type LotDeps = {
  lots: LotRepository;
  reader: Pick<StockReader, "presentation">;
  audit: AuditTrail;
};

/** "31/08/2027", for the change log, which shows the text as it is. */
const dateText = (date: string | null) => (date ? date.split("-").reverse().join("/") : "sin vencimiento");

/**
 * A lot keeps the first expiry it was given, so one typed wrong is corrected here, with a reason
 * (D71). It is the lot's own: it changes in every warehouse, and no stock moves.
 */
export async function correctLotExpiry(deps: LotDeps, actor: Actor, input: unknown): Promise<void> {
  assertCan(actor, "inventory.manage");
  const data = validateInput(lotExpirySchema, input);
  const lot = await deps.lots.findById(data.lotId);
  if (!lot) throw new DomainError("NOT_FOUND", { entity: "lot", id: data.lotId });
  const expiresOn = data.expiresOn || null;
  if (expiresOn === lot.expiresOn) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { expiresOn: ["Es el vencimiento que el lote ya tiene."] },
    });
  }
  const presentation = await deps.reader.presentation(lot.presentationId);
  await deps.lots.setExpiry(lot.id, expiresOn);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.correct_lot_expiry",
    entityType: "lot",
    entityId: lot.id,
    payload: {
      name: `${presentation?.productName ?? ""} (${presentation?.code ?? ""}), lote ${lot.code}: de ${dateText(lot.expiresOn)} a ${dateText(expiresOn)}. Motivo: ${data.reason}`,
      expiresOn,
      previous: lot.expiresOn,
      reason: data.reason,
    },
  });
}
