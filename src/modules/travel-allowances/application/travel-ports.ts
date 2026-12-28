import type {
  ExpenseCategory,
  ExpenseReportStatus,
  Payer,
  VehicleCostCategory,
} from "../domain/expense-report";

export type PersonRef = { id: string; name: string; isActive: boolean };

export type Vehicle = { id: string; name: string; personInCharge: PersonRef | null; isActive: boolean };

export type VehicleRecord = { name: string; comparisonName: string; personInChargeId: string | null };

export interface VehicleRepository {
  /** Active ones first, by name. */
  list(): Promise<Vehicle[]>;
  findById(id: string): Promise<Vehicle | undefined>;
  insert(record: VehicleRecord): Promise<{ id: string }>;
  update(id: string, record: VehicleRecord): Promise<void>;
  setActive(id: string, active: boolean): Promise<void>;
}

/** A cost Agrosoil paid for a vehicle outside any allowance report. */
export type VehicleCost = {
  id: string;
  costDate: string;
  category: VehicleCostCategory;
  amount: string;
  vehicle: { id: string; name: string };
  controlCode: string | null;
  description: string | null;
  /** The invoice's photo, front and back, when it has them. */
  receiptId: string | null;
  receiptBackId: string | null;
  recorded: Signature;
};

export type VehicleCostRecord = {
  vehicleId: string;
  costDate: string;
  category: VehicleCostCategory;
  amount: string;
  controlCode: string | null;
  description: string | null;
};

/** A vehicle cost in an allowance report already sent: listed beside the direct ones, changed in the report. */
export type ReportedVehicleCost = {
  expenseId: string;
  reportId: string;
  technicianName: string;
  costDate: string;
  category: VehicleCostCategory;
  amount: string;
  paidBy: Payer;
  vehicle: { id: string; name: string };
  controlCode: string | null;
  description: string | null;
};

export interface VehicleCostRepository {
  /** Newest first. */
  list(): Promise<VehicleCost[]>;
  /** Maintenance and accessories in reports submitted, approved or paid; newest first. */
  fromReports(): Promise<ReportedVehicleCost[]>;
  findById(id: string): Promise<VehicleCost | undefined>;
  insert(record: VehicleCostRecord, recordedBy: string): Promise<{ id: string }>;
  update(id: string, record: VehicleCostRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

export type TravelExpense = {
  id: string;
  expenseDate: string;
  category: ExpenseCategory;
  amount: string;
  paidBy: Payer;
  vehicle: { id: string; name: string } | null;
  odometer: number | null;
  controlCode: string | null;
  description: string | null;
  /** The receipt's photo, front and back, when it has them. */
  receiptId: string | null;
  receiptBackId: string | null;
  /** Administration's last change, when someone other than the technician made it (D68). */
  corrected: Signature | null;
};

export type Signature = { byName: string | null; at: Date };

export type ExpenseReport = {
  id: string;
  technician: { id: string; name: string; documentId: string | null };
  weekStart: string;
  status: ExpenseReportStatus;
  position: string | null;
  workZone: string | null;
  cashAdvance: string;
  observations: string | null;
  returnReason: string | null;
  submitted: Signature | null;
  approved: Signature | null;
  paid: Signature | null;
  expenses: TravelExpense[];
};

export type ExpenseReportListItem = {
  id: string;
  technician: { id: string; name: string };
  weekStart: string;
  status: ExpenseReportStatus;
  cashAdvance: string;
  /** What the technician paid. */
  subtotal: string;
  expenseCount: number;
};

export type ExpenseReportRecord = {
  technicianId: string;
  weekStart: string;
  position: string | null;
  workZone: string | null;
  cashAdvance: string;
  observations: string | null;
};

export type ExpenseRecord = {
  expenseDate: string;
  category: ExpenseCategory;
  amount: string;
  paidBy: Payer;
  vehicleId: string | null;
  odometer: number | null;
  controlCode: string | null;
  description: string | null;
  /** Who changed it, when it isn't the report's technician; null clears an earlier mark. */
  correctedBy: string | null;
};

export type StatusChange =
  | { status: "submitted"; by: string }
  | { status: "approved"; by: string }
  | { status: "paid"; by: string }
  | { status: "draft"; returnReason: string };

export interface ExpenseReportRepository {
  list(filter: { technicianId?: string; status?: ExpenseReportStatus }): Promise<ExpenseReportListItem[]>;
  findById(id: string): Promise<ExpenseReport | undefined>;
  findIdByWeek(technicianId: string, weekStart: string): Promise<string | undefined>;
  insert(record: ExpenseReportRecord): Promise<{ id: string }>;
  updateHeader(
    id: string,
    header: Pick<ExpenseReportRecord, "position" | "workZone" | "cashAdvance" | "observations">,
  ): Promise<void>;
  /** Moves the report only if it is still in one of `from`; false when it moved on meanwhile. */
  changeStatus(id: string, from: readonly ExpenseReportStatus[], change: StatusChange): Promise<boolean>;
  delete(id: string): Promise<void>;
  /** The expense and the report it belongs to. */
  findExpense(expenseId: string): Promise<{ reportId: string; expense: TravelExpense } | undefined>;
  addExpense(reportId: string, expense: ExpenseRecord): Promise<{ id: string }>;
  updateExpense(expenseId: string, expense: ExpenseRecord): Promise<void>;
  deleteExpense(expenseId: string): Promise<void>;
  /**
   * What a technician paid in a month, by expense date, on reports already sent: submitted, approved
   * or paid. A draft isn't counted until it is sent.
   */
  spentInMonth(technicianId: string, monthStart: string): Promise<string>;
}

export type TechnicianProfile = { position: string | null; workZone: string | null };

/** Facts from other modules: who reports, their profile, who can be in charge of a vehicle. */
export interface TravelLookups {
  /** Active sales technicians, by name. */
  technicians(): Promise<{ id: string; name: string }[]>;
  isTechnician(userId: string): Promise<boolean>;
  profile(userId: string): Promise<TechnicianProfile>;
  /** Active users of any role, by name: a vehicle can be in anyone's charge. */
  activeUsers(): Promise<{ id: string; name: string }[]>;
  isActiveUser(userId: string): Promise<boolean>;
}

export type MonthlyLimit = { technicianId: string; amount: string };

export interface MonthlyLimitStore {
  /** The technician's limit, or the default when none was set. */
  limitOf(technicianId: string): Promise<string>;
  list(): Promise<MonthlyLimit[]>;
  set(technicianId: string, amount: string, updatedBy: string): Promise<void>;
}
