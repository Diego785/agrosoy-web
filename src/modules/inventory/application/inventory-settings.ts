import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import type { SettingsStore } from "@/shared/application/settings-store";
import { validateInput } from "@/shared/application/validate-input";

/** The day inventory starts (D51); nothing moves stock until it is set. */
export type InventorySettings = { startsOn: string | null };

const storedSchema = z.object({ startsOn: z.iso.date().nullable() });

export const inventoryStartSchema = z.object({
  startsOn: z.iso.date({ error: "Escribe la fecha como dd/mm/aaaa." }),
});

export type InventoryStartInput = z.input<typeof inventoryStartSchema>;

export type InventorySettingsDeps = { settings: SettingsStore; audit: AuditTrail };

/** What is stored, or no start day when nothing (or something unreadable) is. */
export async function readInventorySettings(settings: SettingsStore): Promise<InventorySettings> {
  const parsed = storedSchema.safeParse(await settings.get("inventory"));
  return parsed.success ? parsed.data : { startsOn: null };
}

export async function inventorySettings(
  deps: Pick<InventorySettingsDeps, "settings">,
  actor: Actor,
): Promise<InventorySettings> {
  assertCan(actor, "inventory.view");
  return readInventorySettings(deps.settings);
}

/**
 * Sets the day inventory starts. Moving it later only changes what notes confirmed from then on do;
 * what already moved stays in the kardex.
 */
export async function setInventoryStart(
  deps: InventorySettingsDeps,
  actor: Actor,
  input: unknown,
): Promise<void> {
  assertCan(actor, "inventory.manage");
  const { startsOn } = validateInput(inventoryStartSchema, input);
  const current = await readInventorySettings(deps.settings);
  if (current.startsOn === startsOn) return;
  await deps.settings.set("inventory", { startsOn }, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "inventory.set_start",
    entityType: "setting",
    entityId: "inventory",
    payload: { startsOn, previous: current.startsOn },
  });
}
