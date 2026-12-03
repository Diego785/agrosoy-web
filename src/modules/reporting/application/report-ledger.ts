import { Money } from "@/shared/domain/money";
import { dueDates, ledgerByTechnician } from "@/modules/receivables/application/statement-use-cases";
import { overdueByCampaign, totalOverdue } from "@/modules/receivables/domain/overdue";
import type { ReportFilter } from "./report-filter";
import type { ReportCustomer, ReportDeps } from "./report-ports";

export type LedgerPiece = Awaited<ReturnType<typeof ledgerByTechnician>>[number];

/**
 * The ledger split by whose sale each piece is (D46), cut down to the report's filter: campaign,
 * customer, technician and the customer's zone of today. The split runs on every entry of each
 * customer and campaign first, so a filter never moves a payment from one technician to another.
 */
export async function ledgerPieces(
  deps: ReportDeps,
  filter: ReportFilter,
): Promise<{ pieces: LedgerPiece[]; customerOf: Map<string, ReportCustomer> }> {
  const [entries, customers] = await Promise.all([
    deps.statements.entries({ campaignId: filter.campaign, customerId: filter.customer }),
    deps.reports.customers(),
  ]);
  const customerOf = new Map(customers.map((customer) => [customer.id, customer]));
  const pieces = (await ledgerByTechnician(deps.statements, entries, customers)).filter(
    (piece) =>
      (filter.technician === undefined || piece.technicianId === filter.technician) &&
      (filter.zone === undefined || customerOf.get(piece.customerId)?.zoneId === filter.zone),
  );
  return { pieces, customerOf };
}

/**
 * What is overdue in some pieces (D37): each customer's balance in each campaign whose due date, or
 * the customer's extension, has passed.
 */
export async function overdueCounter(
  deps: ReportDeps,
  pieces: readonly LedgerPiece[],
): Promise<(pieces: readonly LedgerPiece[]) => Money> {
  const [campaigns, extensions] = await Promise.all([
    deps.statements.campaigns(),
    deps.statements.extensions([...new Set(pieces.map((piece) => piece.customerId))]),
  ]);
  const dueOf = dueDates(campaigns, extensions);
  const today = deps.today();
  return (some) =>
    Money.sum(
      [...Map.groupBy(some, (piece) => piece.customerId)].map(([customerId, own]) =>
        totalOverdue(overdueByCampaign(own, (campaignId) => dueOf(customerId, campaignId)?.dueOn, today)),
      ),
    );
}
