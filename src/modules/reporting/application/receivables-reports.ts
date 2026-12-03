import type { Actor } from "@/shared/application/actor";
import { Money } from "@/shared/domain/money";
import type { Season } from "@/modules/campaigns/domain/campaign";
import {
  agingView,
  totalsView,
  type AgingView,
  type StatementTotalsView,
} from "@/modules/receivables/application/statement-view";
import { aging } from "@/modules/receivables/domain/aging";
import { collectedPerMille, ledgerTotals } from "@/modules/receivables/domain/statement";
import { reportFilterFor } from "./report-filter";
import { ledgerPieces, overdueCounter, type LedgerPiece } from "./report-ledger";
import type { ReportDeps, ReportNamed } from "./report-ports";

type CampaignRef = { id: string; season: Season; year: number };

export type ReceivableRow = {
  customerCode: number;
  customerName: string;
  zoneName: string | null;
  technicianName: string | null;
  campaign: CampaignRef;
  balance: string;
  aging: AgingView;
  overdue: string;
};

export type Receivables = {
  rows: ReceivableRow[];
  totals: { balance: string; aging: AgingView; overdue: string };
};

/**
 * Report 2: what each customer owes in each campaign, split by the technician whose sale it is
 * (D46), with how old it is and how much is past its due date (D37). Only balances still to
 * collect: a balance in the customer's favor is in report 3.
 */
export async function receivables(deps: ReportDeps, actor: Actor, input: unknown): Promise<Receivables> {
  const filter = reportFilterFor(actor, input);
  const [{ pieces, customerOf }, campaigns, technicians, zones] = await Promise.all([
    ledgerPieces(deps, filter),
    deps.statements.campaigns(),
    deps.reports.technicians(),
    deps.reports.zones(),
  ]);
  const overdueOf = await overdueCounter(deps, pieces);
  const today = deps.today();
  const campaignOf = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const technicianName = namesOf(technicians);
  const zoneName = namesOf(zones);

  const rows = [
    ...Map.groupBy(pieces, (piece) => `${piece.customerId}|${piece.campaignId}|${piece.technicianId ?? ""}`),
  ]
    .flatMap(([, own]) => {
      const { customerId, campaignId, technicianId } = own[0]!;
      const customer = customerOf.get(customerId);
      const campaign = campaignOf.get(campaignId);
      const balance = Money.sum(own.map((piece) => piece.amount));
      if (!customer || !campaign || !balance.isPositive()) return [];
      return [
        {
          customerCode: customer.code,
          customerName: customer.name,
          zoneName: zoneName(customer.zoneId),
          technicianName: technicianName(technicianId),
          campaign: { id: campaign.id, season: campaign.season, year: campaign.year },
          startsOn: campaign.startsOn,
          balance,
          aging: aging(own, today),
          overdue: overdueOf(own),
        },
      ];
    })
    // By customer; in each, the newest campaign first, then by technician.
    .toSorted(
      (a, b) =>
        a.customerName.localeCompare(b.customerName, "es") ||
        b.startsOn.localeCompare(a.startsOn) ||
        compareNames(a.technicianName, b.technicianName),
    );

  const sum = (pick: (row: (typeof rows)[number]) => Money) => Money.sum(rows.map(pick));
  return {
    rows: rows.map((row) => ({
      customerCode: row.customerCode,
      customerName: row.customerName,
      zoneName: row.zoneName,
      technicianName: row.technicianName,
      campaign: row.campaign,
      balance: row.balance.toDecimalString(),
      aging: agingView(row.aging),
      overdue: row.overdue.toDecimalString(),
    })),
    totals: {
      balance: sum((row) => row.balance).toDecimalString(),
      aging: agingView({
        upTo30: sum((row) => row.aging.upTo30),
        upTo60: sum((row) => row.aging.upTo60),
        upTo90: sum((row) => row.aging.upTo90),
        over90: sum((row) => row.aging.over90),
      }),
      overdue: sum((row) => row.overdue).toDecimalString(),
    },
  };
}

export type CustomerStatusRow = {
  customerCode: number;
  customerName: string;
  zoneName: string | null;
  /** Who looks after the customer today. */
  technicianName: string | null;
  totals: StatementTotalsView;
  overdue: string;
};

export type CustomerStatusGroup = {
  rows: CustomerStatusRow[];
  totals: StatementTotalsView;
  overdue: string;
};

export type CustomerStatus = { owing: CustomerStatusGroup; settled: CustomerStatusGroup };

/**
 * Report 3: the customers who owe and those who are paid up, with the statement's columns. Paid up
 * includes a balance in the customer's favor, as "Cancelado" does in the spreadsheet.
 */
export async function customerStatus(
  deps: ReportDeps,
  actor: Actor,
  input: unknown,
): Promise<CustomerStatus> {
  const filter = reportFilterFor(actor, input);
  const [{ pieces, customerOf }, technicians, zones] = await Promise.all([
    ledgerPieces(deps, filter),
    deps.reports.technicians(),
    deps.reports.zones(),
  ]);
  const overdueOf = await overdueCounter(deps, pieces);
  const technicianName = namesOf(technicians);
  const zoneName = namesOf(zones);

  const customers = [...Map.groupBy(pieces, (piece) => piece.customerId)]
    .flatMap(([customerId, own]) => {
      const customer = customerOf.get(customerId);
      if (!customer) return [];
      return [{ customer, own, totals: ledgerTotals(own) }];
    })
    .toSorted((a, b) => a.customer.name.localeCompare(b.customer.name, "es"));

  const group = (members: typeof customers): CustomerStatusGroup => {
    const own = members.flatMap((member) => member.own);
    return {
      rows: members.map(({ customer, own: theirs, totals }) => ({
        customerCode: customer.code,
        customerName: customer.name,
        zoneName: zoneName(customer.zoneId),
        technicianName: technicianName(customer.technicianId),
        totals: totalsView(totals),
        overdue: overdueOf(theirs).toDecimalString(),
      })),
      totals: totalsView(ledgerTotals(own)),
      overdue: overdueOf(own).toDecimalString(),
    };
  };
  return {
    owing: group(customers.filter((member) => member.totals.status === "owing")),
    settled: group(customers.filter((member) => member.totals.status === "settled")),
  };
}

export type ComparisonFigures = {
  /** Customers with a movement in what the row covers. */
  customers: number;
  netSales: string;
  collected: string;
  collectedPerMille: number | null;
  /** What customers still owe, each campaign on its own, as report 2 lists it (D64). */
  debt: string;
  /** Balances in customers' favor, which report 3 lists under "Cancelados". */
  inFavor: string;
  overdue: string;
};

export type ComparisonRow = ComparisonFigures & { name: string | null };

export type ZonesAndTechnicians = {
  zones: ComparisonRow[];
  technicians: ComparisonRow[];
  totals: ComparisonFigures;
};

/**
 * Report 6: zones and technicians side by side, with report 1's figures. A customer's sales count in
 * the zone they are in today; each technician's, as in their portfolio (D46).
 */
export async function zonesAndTechnicians(
  deps: ReportDeps,
  actor: Actor,
  input: unknown,
): Promise<ZonesAndTechnicians> {
  const filter = reportFilterFor(actor, input);
  const [{ pieces, customerOf }, technicians, zones] = await Promise.all([
    ledgerPieces(deps, filter),
    deps.reports.technicians(),
    deps.reports.zones(),
  ]);
  const overdueOf = await overdueCounter(deps, pieces);
  const technicianName = namesOf(technicians);
  const zoneName = namesOf(zones);

  const figures = (some: readonly LedgerPiece[]): ComparisonFigures => {
    const totals = ledgerTotals(some);
    // As report 2 and the overdue part count it: one customer's credit doesn't lower another's debt.
    const balances = [
      ...Map.groupBy(
        some,
        (piece) => `${piece.customerId}|${piece.campaignId}|${piece.technicianId ?? ""}`,
      ).values(),
    ].map((own) => Money.sum(own.map((piece) => piece.amount)));
    return {
      customers: new Set(some.map((piece) => piece.customerId)).size,
      netSales: totals.delivered.subtract(totals.returned).toDecimalString(),
      collected: totals.paid.toDecimalString(),
      collectedPerMille: collectedPerMille(totals),
      debt: Money.sum(balances.filter((balance) => balance.isPositive())).toDecimalString(),
      inFavor: Money.sum(balances.filter((balance) => balance.isNegative()))
        .negate()
        .toDecimalString(),
      overdue: overdueOf(some).toDecimalString(),
    };
  };
  const compare = (
    idOf: (piece: LedgerPiece) => string | null,
    nameOf: (id: string | null) => string | null,
  ): ComparisonRow[] =>
    [...Map.groupBy(pieces, idOf)]
      .map(([id, own]) => ({ name: nameOf(id), ...figures(own) }))
      .toSorted((a, b) => compareNames(a.name, b.name));

  return {
    zones: compare((piece) => customerOf.get(piece.customerId)?.zoneId ?? null, zoneName),
    technicians: compare((piece) => piece.technicianId, technicianName),
    totals: figures(pieces),
  };
}

function namesOf(records: readonly ReportNamed[]): (id: string | null) => string | null {
  const names = new Map(records.map((record) => [record.id, record.name]));
  return (id) => (id === null ? null : (names.get(id) ?? null));
}

/** By name, what has none last. */
function compareNames(a: string | null, b: string | null): number {
  return Number(a === null) - Number(b === null) || (a ?? "").localeCompare(b ?? "", "es");
}
