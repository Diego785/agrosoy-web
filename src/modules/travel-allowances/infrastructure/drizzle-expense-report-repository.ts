import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { storedFiles } from "@/modules/files/infrastructure/files.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { ExpenseReportRepository, Signature, TravelExpense } from "../application/travel-ports";
import { EXPENSE_REPORT_WEEK_KEY, expenseReports, travelExpenses, vehicles } from "./travel.tables";

const technician = alias(users, "technician");
const submitter = alias(users, "submitter");
const approver = alias(users, "approver");
const payer = alias(users, "payer");
const corrector = alias(users, "corrector");
const backPhoto = alias(storedFiles, "back_photo");

const signature = (at: Date | null, byName: string | null): Signature | null => (at ? { at, byName } : null);

function nextMonth(monthStart: string): string {
  const date = new Date(`${monthStart}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}

export function drizzleExpenseReportRepository(executor: DbExecutor): ExpenseReportRepository {
  const selectExpenses = () =>
    executor
      .select({
        id: travelExpenses.id,
        reportId: travelExpenses.reportId,
        expenseDate: travelExpenses.expenseDate,
        category: travelExpenses.category,
        amount: travelExpenses.amount,
        paidBy: travelExpenses.paidBy,
        vehicleId: vehicles.id,
        vehicleName: vehicles.name,
        odometer: travelExpenses.odometer,
        controlCode: travelExpenses.controlCode,
        description: travelExpenses.description,
        receiptId: storedFiles.id,
        receiptBackId: backPhoto.id,
        correctedAt: travelExpenses.correctedAt,
        correctorName: corrector.name,
      })
      .from(travelExpenses)
      .leftJoin(vehicles, eq(vehicles.id, travelExpenses.vehicleId))
      .leftJoin(corrector, eq(corrector.id, travelExpenses.correctedBy))
      .leftJoin(
        storedFiles,
        and(eq(storedFiles.kind, "expense_receipt"), eq(storedFiles.ownerId, travelExpenses.id)),
      )
      .leftJoin(
        backPhoto,
        and(eq(backPhoto.kind, "expense_receipt_back"), eq(backPhoto.ownerId, travelExpenses.id)),
      );
  type ExpenseRow = Awaited<ReturnType<typeof selectExpenses>>[number];
  const expenseView = (row: ExpenseRow): TravelExpense => ({
    id: row.id,
    expenseDate: row.expenseDate,
    category: row.category,
    amount: row.amount,
    paidBy: row.paidBy,
    vehicle: row.vehicleId ? { id: row.vehicleId, name: row.vehicleName ?? "" } : null,
    odometer: row.odometer,
    controlCode: row.controlCode,
    description: row.description,
    receiptId: row.receiptId,
    receiptBackId: row.receiptBackId,
    corrected: signature(row.correctedAt, row.correctorName),
  });

  return {
    async list(filter) {
      const conditions = [
        filter.technicianId ? eq(expenseReports.technicianId, filter.technicianId) : undefined,
        filter.status ? eq(expenseReports.status, filter.status) : undefined,
      ];
      const rows = await executor
        .select({
          id: expenseReports.id,
          technicianId: technician.id,
          technicianName: technician.name,
          weekStart: expenseReports.weekStart,
          status: expenseReports.status,
          cashAdvance: expenseReports.cashAdvance,
          subtotal: sql<string>`coalesce(sum(${travelExpenses.amount}) filter (where ${travelExpenses.paidBy} = 'technician'), 0)::numeric(12, 2)::text`,
          expenseCount: sql<number>`count(${travelExpenses.id})::int`,
        })
        .from(expenseReports)
        .innerJoin(technician, eq(technician.id, expenseReports.technicianId))
        .leftJoin(travelExpenses, eq(travelExpenses.reportId, expenseReports.id))
        .where(and(...conditions))
        .groupBy(expenseReports.id, technician.id)
        .orderBy(desc(expenseReports.weekStart), asc(technician.name));
      return rows.map((row) => ({
        id: row.id,
        technician: { id: row.technicianId, name: row.technicianName },
        weekStart: row.weekStart,
        status: row.status,
        cashAdvance: row.cashAdvance,
        subtotal: row.subtotal,
        expenseCount: row.expenseCount,
      }));
    },

    async findById(id) {
      const [row] = await executor
        .select({
          report: expenseReports,
          technicianName: technician.name,
          technicianDocument: technician.documentId,
          submitterName: submitter.name,
          approverName: approver.name,
          payerName: payer.name,
        })
        .from(expenseReports)
        .innerJoin(technician, eq(technician.id, expenseReports.technicianId))
        .leftJoin(submitter, eq(submitter.id, expenseReports.submittedBy))
        .leftJoin(approver, eq(approver.id, expenseReports.approvedBy))
        .leftJoin(payer, eq(payer.id, expenseReports.paidBy))
        .where(eq(expenseReports.id, id));
      if (!row) return undefined;
      const expenses = await selectExpenses()
        .where(eq(travelExpenses.reportId, id))
        .orderBy(asc(travelExpenses.expenseDate), asc(travelExpenses.createdAt));
      const { report } = row;
      return {
        id: report.id,
        technician: { id: report.technicianId, name: row.technicianName, documentId: row.technicianDocument },
        weekStart: report.weekStart,
        status: report.status,
        position: report.position,
        workZone: report.workZone,
        cashAdvance: report.cashAdvance,
        observations: report.observations,
        returnReason: report.returnReason,
        submitted: signature(report.submittedAt, row.submitterName),
        approved: signature(report.approvedAt, row.approverName),
        paid: signature(report.paidAt, row.payerName),
        expenses: expenses.map(expenseView),
      };
    },

    async findIdByWeek(technicianId, weekStart) {
      const [row] = await executor
        .select({ id: expenseReports.id })
        .from(expenseReports)
        .where(and(eq(expenseReports.technicianId, technicianId), eq(expenseReports.weekStart, weekStart)));
      return row?.id;
    },

    async insert(record) {
      const [row] = await executor
        .insert(expenseReports)
        .values(record)
        .returning({ id: expenseReports.id })
        .catch((error: unknown) => {
          if (violatedUniqueConstraint(error) === EXPENSE_REPORT_WEEK_KEY) {
            throw new DomainError("DUPLICATE", { field: "weekOf" });
          }
          throw error;
        });
      if (!row) throw new Error("Insert returned no expense report");
      return row;
    },

    async updateHeader(id, header) {
      await executor.update(expenseReports).set(header).where(eq(expenseReports.id, id));
    },

    async changeStatus(id, from, change) {
      const now = new Date();
      const set =
        change.status === "submitted"
          ? {
              status: change.status,
              submittedBy: change.by,
              submittedAt: now,
              returnReason: null,
              approvedBy: null,
              approvedAt: null,
            }
          : change.status === "approved"
            ? { status: change.status, approvedBy: change.by, approvedAt: now }
            : change.status === "paid"
              ? { status: change.status, paidBy: change.by, paidAt: now }
              : {
                  status: change.status,
                  returnReason: change.returnReason,
                  approvedBy: null,
                  approvedAt: null,
                };
      const moved = await executor
        .update(expenseReports)
        .set(set)
        .where(and(eq(expenseReports.id, id), inArray(expenseReports.status, [...from])))
        .returning({ id: expenseReports.id });
      return moved.length > 0;
    },

    async delete(id) {
      await executor.delete(expenseReports).where(eq(expenseReports.id, id));
    },

    async findExpense(expenseId) {
      const [row] = await selectExpenses().where(eq(travelExpenses.id, expenseId));
      return row && { reportId: row.reportId, expense: expenseView(row) };
    },

    async addExpense(reportId, expense) {
      const [row] = await executor
        .insert(travelExpenses)
        .values({ reportId, ...expense, correctedAt: expense.correctedBy ? new Date() : null })
        .returning({ id: travelExpenses.id });
      if (!row) throw new Error("Insert returned no expense");
      return row;
    },

    async updateExpense(expenseId, expense) {
      await executor
        .update(travelExpenses)
        .set({ ...expense, correctedAt: expense.correctedBy ? new Date() : null })
        .where(eq(travelExpenses.id, expenseId));
    },

    async deleteExpense(expenseId) {
      await executor.delete(travelExpenses).where(eq(travelExpenses.id, expenseId));
    },

    async spentInMonth(technicianId, monthStart) {
      const [row] = await executor
        .select({ total: sql<string>`coalesce(sum(${travelExpenses.amount}), 0)::numeric(12, 2)::text` })
        .from(travelExpenses)
        .innerJoin(expenseReports, eq(expenseReports.id, travelExpenses.reportId))
        .where(
          and(
            eq(expenseReports.technicianId, technicianId),
            ne(expenseReports.status, "draft"),
            eq(travelExpenses.paidBy, "technician"),
            gte(travelExpenses.expenseDate, monthStart),
            lt(travelExpenses.expenseDate, nextMonth(monthStart)),
          ),
        );
      return row?.total ?? "0.00";
    },
  };
}
