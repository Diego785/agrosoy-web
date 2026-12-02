import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import { assertCan, can } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";

const id = z.uuid().optional().catch(undefined);
const day = z.iso.date().optional().catch(undefined);

/**
 * The filters every report reads from its URL (D62); each report uses those that apply to it. A
 * value that doesn't parse is ignored, as in the other lists, so an old link still opens.
 */
export const reportFilterSchema = z.object({
  campaign: id,
  from: day,
  to: day,
  technician: id,
  zone: id,
  customer: id,
  product: id,
  warehouse: id,
  supplier: id,
});

export type ReportFilter = z.output<typeof reportFilterSchema>;

export type ReportFilterKey = keyof ReportFilter;

/**
 * The filter a report runs with. Whoever may not see everyone's figures sees their own: their
 * technician filter is themselves, whatever the URL says (D46, D62).
 */
export function reportFilterFor(actor: Actor, input: unknown): ReportFilter {
  assertCan(actor, "reports.view");
  const filter = validateInput(reportFilterSchema, input);
  return seesEveryone(actor) ? filter : { ...filter, technician: actor.id };
}

/** Administration and management, or whoever administration lets see every technician's figures. */
export function seesEveryone(actor: Actor): boolean {
  return can(actor, "reports.all");
}
