import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import type { LegalCaseSummary } from "@/modules/legal-collection/application/legal-ports";
import { allLegalCases, type LegalDeps } from "@/modules/legal-collection/application/legal-use-cases";
import { reportFilterFor } from "./report-filter";

/**
 * Report 16: the legal department's cases (D74), with what each customer owes, the agreement and its
 * installments, narrowed by campaign, technician or customer. Whoever sees only their own figures
 * sees their own customers' cases (D62).
 */
export async function legalCollectionReport(
  deps: Pick<LegalDeps, "cases" | "lookups" | "settings" | "today">,
  actor: Actor,
  input: unknown,
): Promise<LegalCaseSummary[]> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "legal.manage");
  return (await allLegalCases(deps)).filter(
    (summary) =>
      (!filter.campaign || summary.campaigns.some((campaign) => campaign.id === filter.campaign)) &&
      (!filter.technician || summary.customer.technicianId === filter.technician) &&
      (!filter.customer || summary.customer.id === filter.customer),
  );
}
