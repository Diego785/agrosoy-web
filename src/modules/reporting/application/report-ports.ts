import type { ProductLine } from "@/modules/catalog/domain/product";
import type { StatementReader } from "@/modules/receivables/application/statement-ports";
import type { PaymentTerms } from "@/modules/sales/domain/delivery-note";

/**
 * Confirmed sales added up by note technician, campaign, payment terms and product line. Returns
 * come apart from deliveries, with the terms of the note they return (D46: both belong to the
 * note's technician).
 */
export type SalesTotal = {
  technicianId: string | null;
  campaignId: string;
  type: "delivery" | "return";
  paymentTerms: PaymentTerms;
  line: ProductLine;
  /** US$, positive for both deliveries and returns. */
  amount: string;
};

export type ReportPerson = { id: string; name: string };

/** What reports read besides the ledger. */
export interface ReportReader {
  salesTotals(filter: { campaignId?: string; technicianId?: string }): Promise<SalesTotal[]>;
  /** Technicians, those who left included, and anyone else named on a note as its technician. */
  technicians(): Promise<ReportPerson[]>;
}

export type ReportDeps = {
  reports: ReportReader;
  statements: StatementReader;
};
