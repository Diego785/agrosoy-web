import type { Actor } from "@/shared/application/actor";
import { Money } from "@/shared/domain/money";
import type { Season } from "@/modules/campaigns/domain/campaign";
import { ledgerByTechnician } from "@/modules/receivables/application/statement-use-cases";
import {
  collectedPerMille,
  ledgerTotals,
  type StatementTotals,
} from "@/modules/receivables/domain/statement";
import { reportFilterFor } from "./report-filter";
import { compareOwners, ownerNames, ownerOf } from "./report-ledger";
import type { ReportDeps, SalesTotal } from "./report-ports";

export type TechnicianSummaryFigures = {
  /** Deliveries minus returns, US$. */
  netSales: string;
  /** Net sales of every line that isn't of agrochemicals (D70). */
  withoutAgrochemicals: string;
  /** Net sales of cash notes, and of credit notes; together they are the net sales. */
  cash: string;
  credit: string;
  /** Payments that settled this technician's sales (D46). */
  collected: string;
  /** Collected over net sales, in tenths of a percent; null without sales. */
  collectedPerMille: number | null;
  /** What the technician's customers still owe for their sales, charges and interest included. */
  debt: string;
};

export type TechnicianSummaryRow = TechnicianSummaryFigures & {
  technicianId: string | null;
  technicianName: string | null;
  campaign: { id: string; season: Season; year: number };
};

export type TechnicianSummary = { rows: TechnicianSummaryRow[]; totals: TechnicianSummaryFigures };

/**
 * Report 1: each technician's sales and collections per campaign, the base of their commission
 * (proposal, M11). It follows each technician's sheet: net sales, sales without agrochemicals,
 * cash and credit, collected and its share, and total debt. Sales and debt are split by whose
 * notes they are (D46), as in the portfolio. What went to legal collection has a row of its own: the
 * technician keeps the sale and what was collected until that day (D74).
 */
export async function technicianSummary(
  deps: ReportDeps,
  actor: Actor,
  input: unknown,
): Promise<TechnicianSummary> {
  const filter = reportFilterFor(actor, input);
  const campaignId = filter.campaign;
  const technicianId = filter.technician;

  const [entries, campaigns, sales, technicians] = await Promise.all([
    deps.statements.entries({ campaignId }),
    deps.statements.campaigns(),
    deps.reports.salesTotals({ campaignId, technicianId }),
    deps.reports.technicians(),
  ]);
  const customers = await deps.statements.customers([...new Set(entries.map((entry) => entry.customerId))]);
  const pieces = (await ledgerByTechnician(deps.statements, entries, customers)).filter(
    (piece) => technicianId === undefined || piece.technicianId === technicianId,
  );

  const ledgerOf = Map.groupBy(pieces, (piece) => `${ownerOf(piece)}|${piece.campaignId}`);
  const salesOf = Map.groupBy(sales, (total) => `${total.technicianId ?? ""}|${total.campaignId}`);
  const nameOf = ownerNames(technicians);
  const campaignOf = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const startOf = (row: TechnicianSummaryRow) => campaignOf.get(row.campaign.id)?.startsOn ?? "";

  const rows = [...new Set([...ledgerOf.keys(), ...salesOf.keys()])]
    .map((key) => {
      const [owner = "", campaign = ""] = key.split("|");
      const details = campaignOf.get(campaign);
      if (!details) return null;
      return {
        technicianId: ledgerOf.get(key)?.[0]?.technicianId ?? salesOf.get(key)?.[0]?.technicianId ?? null,
        technicianName: nameOf(owner),
        campaign: { id: details.id, season: details.season, year: details.year },
        ...figures(ledgerTotals(ledgerOf.get(key) ?? []), salesOf.get(key) ?? []),
      };
    })
    .filter((row) => row !== null)
    // Newest campaign first; in each, technicians by name, then legal collection and what has none.
    .toSorted(
      (a, b) => startOf(b).localeCompare(startOf(a)) || compareOwners(a.technicianName, b.technicianName),
    );

  return { rows, totals: figures(ledgerTotals(pieces), sales) };
}

function figures(ledger: StatementTotals, sales: readonly SalesTotal[]): TechnicianSummaryFigures {
  const net = (keep: (total: SalesTotal) => boolean) =>
    Money.sum(
      sales
        .filter(keep)
        .map((total) =>
          total.type === "return" ? Money.parse(total.amount).negate() : Money.parse(total.amount),
        ),
    ).toDecimalString();
  return {
    netSales: ledger.delivered.subtract(ledger.returned).toDecimalString(),
    withoutAgrochemicals: net((total) => !total.isAgrochemical),
    cash: net((total) => total.paymentTerms === "cash"),
    credit: net((total) => total.paymentTerms === "credit"),
    collected: ledger.paid.toDecimalString(),
    collectedPerMille: collectedPerMille(ledger),
    debt: ledger.balance.toDecimalString(),
  };
}
