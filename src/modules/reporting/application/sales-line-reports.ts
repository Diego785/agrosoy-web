import type { Actor } from "@/shared/application/actor";
import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";
import type { Season } from "@/modules/campaigns/domain/campaign";
import {
  measureDelivered,
  measureOf,
  type ContentUnit,
  type ProductLine,
  type SaleUnit,
} from "@/modules/catalog/domain/product";
import { commercialValue, type FreeReason } from "@/modules/sales/domain/delivery-note";
import { reportFilterFor, type ReportFilter } from "./report-filter";
import type { ReportDeps, SalesLine, SalesLineFilter } from "./report-ports";

type CampaignRef = { id: string; season: Season; year: number };

/** What a report says about the presentation of a line. */
export type LinePresentation = {
  presentationCode: string;
  productName: string;
  line: ProductLine;
  content: string;
  unit: ContentUnit;
  saleUnit: SaleUnit;
};

export type ProductSalesRow = LinePresentation & {
  /** In the presentation's sale unit: containers, or liters and kilos. */
  quantity: string;
  liters: string | null;
  kilos: string | null;
  amount: string;
};

export type ProductSales = {
  rows: ProductSalesRow[];
  totals: { liters: string; kilos: string; amount: string };
};

/**
 * Report 5: what was sold of each presentation, net of returns, in its sale unit, in liters or
 * kilos, and in dollars. Free lines are report 8's, and campaign transfers move a sale already
 * counted, so neither is here.
 */
export async function salesByProduct(deps: ReportDeps, actor: Actor, input: unknown): Promise<ProductSales> {
  const filter = reportFilterFor(actor, input);
  const lines = (await deps.reports.salesLines(lineFilter(filter, ["delivery", "return"]))).filter(
    (line) => line.freeOfCharge === null,
  );

  const rows = [...Map.groupBy(lines, (line) => line.presentationId).values()]
    .map((own) => {
      const signed = (line: SalesLine, value: Quantity) => (line.type === "return" ? value.negate() : value);
      const quantity = Quantity.sum(own.map((line) => signed(line, Quantity.parse(line.quantity))));
      const amount = Money.sum(
        own.map((line) =>
          line.type === "return" ? Money.parse(line.total).negate() : Money.parse(line.total),
        ),
      );
      const first = own[0]!;
      const measure = measureDelivered(
        { content: Quantity.parse(first.content), unit: first.unit, saleUnit: first.saleUnit },
        quantity,
      );
      return { ...presentationOf(first), quantity, measure, amount };
    })
    .filter((row) => !row.quantity.isZero() || !row.amount.isZero())
    .toSorted(
      (a, b) =>
        a.line.localeCompare(b.line) ||
        a.productName.localeCompare(b.productName, "es") ||
        a.presentationCode.localeCompare(b.presentationCode),
    );

  const inMeasure = (row: (typeof rows)[number], measure: "l" | "kg") =>
    measureOf(row.unit) === measure ? row.measure : null;
  const total = (measure: "l" | "kg") =>
    Quantity.sum(rows.flatMap((row) => inMeasure(row, measure) ?? [])).toDecimalString();
  return {
    rows: rows.map((row) => ({
      ...presentationOf(row),
      quantity: row.quantity.toDecimalString(),
      liters: inMeasure(row, "l")?.toDecimalString() ?? null,
      kilos: inMeasure(row, "kg")?.toDecimalString() ?? null,
      amount: row.amount.toDecimalString(),
    })),
    totals: {
      liters: total("l"),
      kilos: total("kg"),
      amount: Money.sum(rows.map((row) => row.amount)).toDecimalString(),
    },
  };
}

/** A line of a note, as reports 7 and 8 list it. */
export type ListedLine = LinePresentation & {
  noteDate: string;
  number: number | null;
  sheetNumber: number | null;
  customerName: string;
  technicianName: string | null;
  quantity: string;
};

export type MovedLine = ListedLine & {
  /** The campaign the product was sold in. */
  from: CampaignRef | null;
  /** For a campaign transfer, the one it moves to. */
  to: CampaignRef | null;
  amount: string;
};

export type ReturnsAndTransfers = {
  returns: { rows: MovedLine[]; total: string };
  transfers: { rows: MovedLine[]; total: string };
};

/**
 * Report 7: what customers gave back, and what moved from one campaign to the next (D25). A
 * transfer counts in the campaign it leaves and in the one it reaches.
 */
export async function returnsAndTransfers(
  deps: ReportDeps,
  actor: Actor,
  input: unknown,
): Promise<ReturnsAndTransfers> {
  const filter = reportFilterFor(actor, input);
  const [lines, campaigns, technicians] = await Promise.all([
    deps.reports.salesLines({
      ...lineFilter(filter, ["return", "campaign_transfer"]),
      campaignId: undefined,
    }),
    deps.statements.campaigns(),
    deps.reports.technicians(),
  ]);
  const campaignOf = new Map(
    campaigns.map((campaign) => [
      campaign.id,
      { id: campaign.id, season: campaign.season, year: campaign.year },
    ]),
  );
  const listed = lister(technicians);

  const section = (type: "return" | "campaign_transfer") => {
    const rows = lines
      .filter((line) => line.type === type)
      .map((line) => {
        const from = line.originCampaignId ?? (type === "return" ? line.campaignId : null);
        const to = type === "campaign_transfer" ? line.campaignId : null;
        return { line, from, to };
      })
      .filter(({ from, to }) => filter.campaign === undefined || [from, to].includes(filter.campaign))
      .map(({ line, from, to }) => ({
        ...listed(line),
        from: from ? (campaignOf.get(from) ?? null) : null,
        to: to ? (campaignOf.get(to) ?? null) : null,
        amount: line.total,
      }));
    return { rows, total: Money.sum(rows.map((row) => Money.parse(row.amount))).toDecimalString() };
  };
  return { returns: section("return"), transfers: section("campaign_transfer") };
}

export type FreeLine = ListedLine & {
  reason: FreeReason;
  /** The price it would have had; null when the note gave none. */
  unitPrice: string | null;
  /** Quantity × that price (D41). */
  commercialValue: string | null;
};

export type BonusesAndSamples = { rows: FreeLine[]; totals: { commercialValue: string } };

/** Report 8: product handed over free of charge, why, and what it would have cost (D41). */
export async function bonusesAndSamples(
  deps: ReportDeps,
  actor: Actor,
  input: unknown,
): Promise<BonusesAndSamples> {
  const filter = reportFilterFor(actor, input);
  const [lines, technicians] = await Promise.all([
    deps.reports.salesLines(lineFilter(filter, ["delivery"])),
    deps.reports.technicians(),
  ]);
  const listed = lister(technicians);

  const rows = lines.flatMap((line) => {
    if (line.freeOfCharge === null) return [];
    const unitPrice = UnitPrice.parse(line.unitPrice);
    const value = commercialValue({
      quantity: Quantity.parse(line.quantity),
      unitPrice,
      freeOfCharge: line.freeOfCharge,
    });
    return [
      {
        ...listed(line),
        reason: line.freeOfCharge,
        unitPrice: unitPrice.isPositive() ? line.unitPrice : null,
        commercialValue: value?.toDecimalString() ?? null,
      },
    ];
  });
  return {
    rows,
    totals: {
      commercialValue: Money.sum(
        rows.flatMap((row) => (row.commercialValue ? [Money.parse(row.commercialValue)] : [])),
      ).toDecimalString(),
    },
  };
}

function lineFilter(filter: ReportFilter, types: SalesLineFilter["types"]): SalesLineFilter {
  return {
    types,
    campaignId: filter.campaign,
    technicianId: filter.technician,
    customerId: filter.customer,
    zoneId: filter.zone,
    productId: filter.product,
    from: filter.from,
    to: filter.to,
  };
}

function presentationOf(line: LinePresentation): LinePresentation {
  return {
    presentationCode: line.presentationCode,
    productName: line.productName,
    line: line.line,
    content: line.content,
    unit: line.unit,
    saleUnit: line.saleUnit,
  };
}

function lister(technicians: readonly { id: string; name: string }[]): (line: SalesLine) => ListedLine {
  const names = new Map(technicians.map((technician) => [technician.id, technician.name]));
  return (line) => ({
    ...presentationOf(line),
    noteDate: line.noteDate,
    number: line.number,
    sheetNumber: line.sheetNumber,
    customerName: line.customerName,
    technicianName: line.technicianId ? (names.get(line.technicianId) ?? null) : null,
    quantity: line.quantity,
  });
}
