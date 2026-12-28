import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import type { LegalCaseSummary } from "@/modules/legal-collection/application/legal-ports";
import {
  allLegalCases,
  collectedInLegal,
  type CollectedRow,
  type LegalDeps,
} from "@/modules/legal-collection/application/legal-use-cases";
import { reportFilterFor } from "./report-filter";

/**
 * Report 16: the legal department's cases (D74), with what each customer owes, the agreement and its
 * installments, narrowed by campaign, technician or customer. Whoever sees only their own figures
 * sees their own customers' cases (D62).
 */
export async function legalCollectionReport(
  deps: Pick<LegalDeps, "cases" | "lookups" | "today">,
  actor: Actor,
  input: unknown,
): Promise<LegalCaseSummary[]> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "legal.view");
  return (await allLegalCases(deps)).filter(
    (summary) =>
      (!filter.campaign || summary.campaigns.some((campaign) => campaign.id === filter.campaign)) &&
      (!filter.technician || summary.customer.technicianId === filter.technician) &&
      (!filter.customer || summary.customer.id === filter.customer),
  );
}

/**
 * Report 17: what legal collection brought in between two days, capital recovered and interest paid
 * apart, per customer and campaign (D74). Newest campaign last, customers by name.
 */
export async function legalCollectedReport(
  deps: Pick<LegalDeps, "cases" | "lookups" | "today">,
  actor: Actor,
  input: unknown,
): Promise<CollectedRow[]> {
  const filter = reportFilterFor(actor, input);
  assertCan(actor, "legal.view");
  return (await collectedInLegal(deps, { from: filter.from, to: filter.to }))
    .filter(
      (row) =>
        (!filter.campaign || row.campaign.id === filter.campaign) &&
        (!filter.technician || row.customer.technicianId === filter.technician) &&
        (!filter.customer || row.customer.id === filter.customer),
    )
    .toSorted(
      (a, b) =>
        a.customer.name.localeCompare(b.customer.name, "es") ||
        a.campaign.startsOn.localeCompare(b.campaign.startsOn),
    );
}
