import type {
  ExpenseCategory,
  Payer,
  VehicleCostCategory,
} from "@/modules/travel-allowances/domain/expense-report";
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

/** A vehicle cost Agrosoil paid outside any report (D68, amended 17 December). */
export type ReportVehicleCost = {
  costDate: string;
  category: VehicleCostCategory;
  amount: string;
  vehicle: ReportNamed & { personInCharge: string | null };
};

export interface TravelReportReader {
  expenses(filter: {
    technicianId?: string;
    from?: string;
    to?: string;
    /** Only maintenance and accessories, which belong to a vehicle. */
    vehicleCostsOnly?: boolean;
  }): Promise<ReportTravelExpense[]>;
  vehicleCosts(filter: { from?: string; to?: string }): Promise<ReportVehicleCost[]>;
  /** Limits set by administration; a technician without one has the default. */
  monthlyLimits(): Promise<{ technicianId: string; amount: string }[]>;
}

export type TravelReportDeps = { travel: TravelReportReader };
