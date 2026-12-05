import type { ExpenseCategory, Payer } from "@/modules/travel-allowances/domain/expense-report";
import type { ReportNamed } from "./report-ports";

/** An expense of a report already sent (submitted, approved or paid); drafts don't count (D68). */
export type ReportTravelExpense = {
  technician: ReportNamed;
  expenseDate: string;
  category: ExpenseCategory;
  amount: string;
  paidBy: Payer;
  vehicle: (ReportNamed & { personInCharge: string | null }) | null;
};

export interface TravelReportReader {
  expenses(filter: {
    technicianId?: string;
    from?: string;
    to?: string;
    /** Only maintenance and accessories, which belong to a vehicle. */
    vehicleCostsOnly?: boolean;
  }): Promise<ReportTravelExpense[]>;
  /** Limits set by administration; a technician without one has the default. */
  monthlyLimits(): Promise<{ technicianId: string; amount: string }[]>;
}

export type TravelReportDeps = { travel: TravelReportReader };
