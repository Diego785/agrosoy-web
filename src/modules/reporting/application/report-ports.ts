import type { ContentUnit, SaleUnit } from "@/modules/catalog/domain/product";
import type { StatementReader } from "@/modules/receivables/application/statement-ports";
import type { FreeReason, PaymentTerms } from "@/modules/sales/domain/delivery-note";

/**
 * Confirmed sales added up by note technician, campaign, payment terms and whether the product's
 * line is of agrochemicals (D70). Returns come apart from deliveries, with the terms of the note
 * they return (D46: both belong to the note's technician).
 */
export type SalesTotal = {
  technicianId: string | null;
  campaignId: string;
  type: "delivery" | "return";
  paymentTerms: PaymentTerms;
  isAgrochemical: boolean;
  /** US$, positive for both deliveries and returns. */
  amount: string;
};

/** A line of a confirmed note, with what reports group and filter it by. */
export type SalesLine = {
  noteId: string;
  type: "delivery" | "return" | "campaign_transfer";
  /** The system's number, or null for a note brought in from a sheet, which has its own. */
  number: number | null;
  sheetNumber: number | null;
  noteDate: string;
  /** The note's campaign: for a campaign transfer, the one the product moves to. */
  campaignId: string;
  /** For returns and transfers, the campaign of the line they give back or move. */
  originCampaignId: string | null;
  customerId: string;
  customerName: string;
  technicianId: string | null;
  presentationId: string;
  presentationCode: string;
  productName: string;
  /** The name of the product's line. */
  line: string;
  content: string;
  unit: ContentUnit;
  saleUnit: SaleUnit;
  quantity: string;
  unitPrice: string;
  freeOfCharge: FreeReason | null;
  /** US$; zero for a free line. */
  total: string;
};

export type SalesLineFilter = {
  types: readonly SalesLine["type"][];
  campaignId?: string;
  technicianId?: string;
  customerId?: string;
  zoneId?: string;
  productId?: string;
  from?: string;
  to?: string;
};

/** What a report names by id: a technician, a zone, a product. */
export type ReportNamed = { id: string; name: string };

/** A customer as reports group them: their zone and who looks after them today. */
export type ReportCustomer = {
  id: string;
  code: number;
  name: string;
  zoneId: string | null;
  technicianId: string | null;
};

/** What reports read besides the ledger. */
export interface ReportReader {
  salesTotals(filter: { campaignId?: string; technicianId?: string }): Promise<SalesTotal[]>;
  salesLines(filter: SalesLineFilter): Promise<SalesLine[]>;
  /** Technicians, those who left included, and anyone else named on a note as its technician. */
  technicians(): Promise<ReportNamed[]>;
  customers(): Promise<ReportCustomer[]>;
  zones(): Promise<ReportNamed[]>;
  products(): Promise<ReportNamed[]>;
}

export type ReportDeps = {
  reports: ReportReader;
  statements: StatementReader;
  /** Today's business date in Bolivia, to age the debt. */
  today: () => string;
};
