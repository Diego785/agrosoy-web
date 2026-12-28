import { eq, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { testDb } from "@test/test-database";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { storedFiles } from "@/modules/files/infrastructure/files.tables";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { travelAllowances, vehicleCosts } from "@/modules/reporting/application/travel-reports";
import { drizzleTravelReportReader } from "@/modules/reporting/infrastructure/drizzle-travel-report-reader";
import type { Role } from "@/shared/domain/role";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  attachExpenseReceipt,
  expenseReceiptFile,
  removeExpenseReceipt,
} from "../application/expense-receipt";
import {
  addExpense,
  approveExpenseReport,
  deleteExpenseReport,
  getExpenseReport,
  listExpenseReports,
  payExpenseReport,
  removeExpense,
  returnExpenseReport,
  startExpenseReport,
  submitExpenseReport,
  updateExpense,
  updateExpenseReport,
} from "../application/expense-report-use-cases";
import type { ExpenseInput } from "../application/travel-schemas";
import { listMonthlyLimits, setMonthlyLimit } from "../application/monthly-limits";
import {
  createVehicle,
  expenseVehicleOptions,
  setVehicleActive,
  updateVehicle,
} from "../application/vehicle-use-cases";
import { drizzleExpenseReportRepository } from "./drizzle-expense-report-repository";
import { drizzleMonthlyLimitStore, drizzleTravelLookups } from "./drizzle-travel-lookups";
import {
  attachVehicleCostReceipt,
  listVehicleCosts,
  recordVehicleCost,
  removeVehicleCost,
  updateVehicleCost,
  vehicleCostReceiptFile,
} from "../application/vehicle-cost-use-cases";
import { drizzleVehicleCostRepository } from "./drizzle-vehicle-cost-repository";
import { drizzleVehicleRepository } from "./drizzle-vehicle-repository";
import { travelExpenses } from "./travel.tables";

// Thursday 3 December 2026: its week runs from Monday 30 November, across two months.
const TODAY = "2026-12-03";
const deps = () => ({
  reports: drizzleExpenseReportRepository(testDb),
  vehicles: drizzleVehicleRepository(testDb),
  lookups: drizzleTravelLookups(testDb),
  limits: drizzleMonthlyLimitStore(testDb),
  files: drizzleFileStore(testDb),
  audit: drizzleAuditTrail(testDb),
  today: () => TODAY,
});
const reportDeps = () => ({ travel: drizzleTravelReportReader(testDb) });
const costDeps = () => ({ ...deps(), costs: drizzleVehicleCostRepository(testDb) });
const photo = (fill: number) =>
  Uint8Array.from({ length: 2000 }, (_, index) => [0xff, 0xd8, 0xff][index] ?? fill);

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

const expense = (values: Partial<ExpenseInput>): ExpenseInput => ({
  expenseDate: "2026-12-01",
  category: "lodging",
  amount: "100",
  paidBy: "technician",
  vehicleId: "",
  odometer: "",
  controlCode: "",
  description: "",
  ...values,
});

async function people() {
  const favio = await user("Favio Añez", "sales_technician");
  const saul = await user("Saúl Ávila", "sales_technician");
  const liz = await user("Liz Rojas", "manager");
  await testDb.update(users).set({ position: "Ejecutivo de ventas" }).where(eq(users.id, favio.id));
  const { id: vehicleId } = await createVehicle(deps(), liz, {
    name: "2456-KLM",
    personInChargeId: favio.id,
  });
  return { favio, saul, liz, vehicleId };
}

describe("weekly expense reports (M10, D30, D68)", () => {
  it("adds a week's expenses and works out what is reimbursed and the month's limit", async () => {
    const { favio, vehicleId } = await people();
    const { id } = await startExpenseReport(deps(), favio, { weekOf: "2026-12-02", cashAdvance: "500" });
    await expect(
      startExpenseReport(deps(), favio, { weekOf: "2026-11-30", cashAdvance: "" }),
    ).rejects.toMatchObject({
      code: "DUPLICATE",
      details: { field: "weekOf" },
    });
    await expect(
      startExpenseReport(deps(), favio, { weekOf: "2026-12-07", cashAdvance: "" }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { weekOf: ["Esa semana todavía no empezó."] } },
    });

    await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-11-30", category: "fuel", amount: "300", odometer: "125400" }),
    );
    // Only vehicle costs can be paid by Agrosoil; only fuel keeps the odometer.
    await addExpense(
      deps(),
      favio,
      id,
      expense({ amount: "150", paidBy: "company", odometer: "99", controlCode: " 7A-3F " }),
    );
    await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-12-02", category: "food", amount: "80,50" }),
    );
    await addExpense(
      deps(),
      favio,
      id,
      expense({ category: "vehicle_repairs", amount: "900", paidBy: "company", vehicleId }),
    );
    // A Sunday belongs to the week that ends that day.
    await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-12-06", category: "vehicle_accessories", amount: "120", vehicleId }),
    );

    await expect(
      addExpense(
        deps(),
        favio,
        id,
        expense({ expenseDate: "2026-12-07", category: "entertainment", vehicleId: "" }),
      ),
    ).rejects.toMatchObject({
      details: {
        fieldErrors: {
          expenseDate: ["Tiene que ser de la semana del informe: del 30/11 al 06/12."],
          description: ["Escribe para qué fue."],
        },
      },
    });
    await expect(
      addExpense(deps(), favio, id, expense({ category: "vehicle_repairs" })),
    ).rejects.toMatchObject({
      details: { fieldErrors: { vehicleId: ["Elige el vehículo."] } },
    });

    const report = await getExpenseReport(deps(), favio, id);
    expect(report).toMatchObject({
      weekStart: "2026-11-30",
      status: "draft",
      position: "Ejecutivo de ventas",
      cashAdvance: "500.00",
      totals: { subtotal: "650.50", paidByCompany: "900.00", cashAdvance: "500.00", balance: "150.50" },
      allowed: { edit: true, submit: true, approve: false, returnIt: false, pay: false },
    });
    expect(
      report.expenses.map((row) => [row.category, row.amount, row.paidBy, row.odometer, row.controlCode]),
    ).toEqual([
      ["fuel", "300.00", "technician", 125400, null],
      ["lodging", "150.00", "technician", null, "7A-3F"],
      ["vehicle_repairs", "900.00", "company", null, null],
      ["food", "80.50", "technician", null, null],
      ["vehicle_accessories", "120.00", "technician", null, null],
    ]);
    expect(report.categories).toMatchObject({
      fuel: "300.00",
      vehicle_repairs: "0.00",
      vehicle_accessories: "120.00",
    });
    // A draft counts on its own page, in the month of each expense.
    expect(report.months).toEqual([
      { month: "2026-11-01", spent: "300.00", limit: "4800.00", remaining: "4500.00" },
      { month: "2026-12-01", spent: "350.50", limit: "4800.00", remaining: "4449.50" },
    ]);

    const lodging = report.expenses[1]!;
    await updateExpense(
      deps(),
      favio,
      lodging.id,
      expense({ amount: "180", description: "Hotel en San Julián" }),
    );
    await removeExpense(deps(), favio, report.expenses[3]!.id);
    await updateExpenseReport(deps(), favio, id, { cashAdvance: "700", observations: "Gira por San Julián" });
    expect((await getExpenseReport(deps(), favio, id)).totals).toEqual({
      subtotal: "600.00",
      paidByCompany: "900.00",
      cashAdvance: "700.00",
      balance: "-100.00",
    });
  });

  it("goes from draft to paid, with who and when; only management approves and pays", async () => {
    const { favio, saul, liz } = await people();
    const { id } = await startExpenseReport(deps(), favio, { weekOf: "2026-11-24", cashAdvance: "" });
    await expect(submitExpenseReport(deps(), favio, id)).rejects.toMatchObject({
      details: { fieldErrors: { root: ["Agrega al menos un gasto antes de enviarlo."] } },
    });
    await addExpense(deps(), favio, id, expense({ expenseDate: "2026-11-25", amount: "200" }));

    await expect(getExpenseReport(deps(), saul, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(addExpense(deps(), saul, id, expense({ expenseDate: "2026-11-25" }))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(submitExpenseReport(deps(), saul, id)).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await deps().reports.spentInMonth(favio.id, "2026-11-01")).toBe("0.00");
    await submitExpenseReport(deps(), favio, id);
    expect(await deps().reports.spentInMonth(favio.id, "2026-11-01")).toBe("200.00");
    await expect(addExpense(deps(), favio, id, expense({ expenseDate: "2026-11-25" }))).rejects.toMatchObject(
      {
        code: "INVALID_STATE",
      },
    );
    await expect(approveExpenseReport(deps(), saul, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(payExpenseReport(deps(), liz, id)).rejects.toMatchObject({ code: "INVALID_STATE" });

    await approveExpenseReport(deps(), liz, id);
    await returnExpenseReport(deps(), liz, id, { reason: "Falta la factura del hotel" });
    let report = await getExpenseReport(deps(), favio, id);
    expect(report).toMatchObject({
      status: "draft",
      returnReason: "Falta la factura del hotel",
      approved: null,
    });
    expect(report.allowed.edit).toBe(true);

    await submitExpenseReport(deps(), favio, id);
    await approveExpenseReport(deps(), liz, id);
    await payExpenseReport(deps(), liz, id);
    report = await getExpenseReport(deps(), liz, id);
    expect(report).toMatchObject({
      status: "paid",
      returnReason: null,
      submitted: { byName: "Favio Añez" },
      approved: { byName: "Liz Rojas" },
      paid: { byName: "Liz Rojas" },
      allowed: { edit: false, submit: false, approve: false, returnIt: false, pay: false },
    });
    await expect(returnExpenseReport(deps(), liz, id, { reason: "Otra vez" })).rejects.toMatchObject({
      code: "INVALID_STATE",
    });

    await startExpenseReport(deps(), saul, { weekOf: "2026-11-30", cashAdvance: "100" });
    expect(
      (await listExpenseReports(deps(), favio, { technician: saul.id })).map((row) => row.technician.name),
    ).toEqual(["Favio Añez"]);
    expect(await listExpenseReports(deps(), liz, {})).toMatchObject([
      { technician: { name: "Saúl Ávila" }, status: "draft", subtotal: "0.00", expenseCount: 0 },
      { technician: { name: "Favio Añez" }, status: "paid", subtotal: "200.00", expenseCount: 1 },
    ]);
    expect(await listExpenseReports(deps(), liz, { status: "paid" })).toHaveLength(1);

    const actions = await testDb
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(like(auditLog.action, "travel.%_report"))
      .orderBy(auditLog.occurredAt);
    expect(actions.map((row) => row.action)).toEqual([
      "travel.create_report",
      "travel.submit_report",
      "travel.approve_report",
      "travel.return_report",
      "travel.submit_report",
      "travel.approve_report",
      "travel.pay_report",
      "travel.create_report",
    ]);
  });

  it("lets administration correct any report until it is paid, without returning it (D68)", async () => {
    const { favio, saul, liz, vehicleId } = await people();
    const yanine = await user("Yanine Paz", "admin");
    const { id } = await startExpenseReport(deps(), favio, { weekOf: "2026-11-24", cashAdvance: "300" });
    const { id: lodging } = await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-11-25", amount: "200" }),
    );
    const { id: food } = await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-11-25", category: "food", amount: "50" }),
    );
    await submitExpenseReport(deps(), favio, id);

    // Sent, the technician no longer changes it and another technician never could.
    await expect(
      updateExpense(deps(), favio, lodging, expense({ expenseDate: "2026-11-25", amount: "180" })),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    await expect(removeExpense(deps(), saul, food)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await getExpenseReport(deps(), yanine, id)).allowed).toEqual({
      edit: true,
      submit: false,
      approve: true,
      returnIt: true,
      pay: false,
    });

    await updateExpense(
      deps(),
      yanine,
      lodging,
      expense({ expenseDate: "2026-11-25", amount: "180", controlCode: "9B-41" }),
    );
    await removeExpense(deps(), yanine, food);
    await approveExpenseReport(deps(), liz, id);
    // Approved, it can still be corrected, and it stays approved.
    await addExpense(
      deps(),
      yanine,
      id,
      expense({
        expenseDate: "2026-11-26",
        category: "vehicle_repairs",
        amount: "400",
        paidBy: "company",
        vehicleId,
      }),
    );
    await attachExpenseReceipt(deps(), yanine, lodging, photo(1));
    await updateExpenseReport(deps(), yanine, id, { cashAdvance: "200", observations: "Adelanto corregido" });

    const report = await getExpenseReport(deps(), favio, id);
    expect(report).toMatchObject({
      status: "approved",
      // The header keeps the technician's position, not administration's.
      position: "Ejecutivo de ventas",
      cashAdvance: "200.00",
      observations: "Adelanto corregido",
      totals: { subtotal: "180.00", paidByCompany: "400.00", cashAdvance: "200.00", balance: "-20.00" },
      allowed: { edit: false, submit: false },
    });
    expect(report.expenses.map((row) => [row.category, row.amount, row.controlCode])).toEqual([
      ["lodging", "180.00", "9B-41"],
      ["vehicle_repairs", "400.00", null],
    ]);
    // Each expense administration changed or added carries its name (17 December).
    expect(report.expenses.map((row) => row.corrected?.byName)).toEqual(["Yanine Paz", "Yanine Paz"]);
    expect(await deps().reports.spentInMonth(favio.id, "2026-11-01")).toBe("180.00");

    await payExpenseReport(deps(), yanine, id);
    const closed = [
      () => addExpense(deps(), yanine, id, expense({ expenseDate: "2026-11-26" })),
      () => updateExpense(deps(), yanine, lodging, expense({ expenseDate: "2026-11-26" })),
      () => removeExpense(deps(), yanine, lodging),
      () => removeExpenseReceipt(deps(), yanine, lodging),
      () => updateExpenseReport(deps(), yanine, id, { cashAdvance: "0" }),
    ];
    for (const attempt of closed) await expect(attempt()).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect((await getExpenseReport(deps(), yanine, id)).allowed.edit).toBe(false);

    // The change log says who made each correction.
    const corrections = await testDb
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.actorId, yanine.id))
      .orderBy(auditLog.occurredAt);
    expect(corrections.map((row) => row.action)).toEqual([
      "travel.update_expense",
      "travel.remove_expense",
      "travel.add_expense",
      "travel.attach_receipt",
      "travel.update_report",
      "travel.pay_report",
    ]);
  });

  it("drops the correction mark once the technician changes the expense again", async () => {
    const { favio, liz } = await people();
    const yanine = await user("Yanine Paz", "admin");
    const { id } = await startExpenseReport(deps(), favio, { weekOf: "2026-11-24", cashAdvance: "0" });
    const { id: lodging } = await addExpense(
      deps(),
      favio,
      id,
      expense({ expenseDate: "2026-11-25", amount: "200" }),
    );
    expect((await getExpenseReport(deps(), favio, id)).expenses[0]?.corrected).toBeNull();
    await submitExpenseReport(deps(), favio, id);
    await updateExpense(deps(), yanine, lodging, expense({ expenseDate: "2026-11-25", amount: "180" }));
    expect((await getExpenseReport(deps(), favio, id)).expenses[0]?.corrected?.byName).toBe("Yanine Paz");

    await returnExpenseReport(deps(), liz, id, { reason: "Revisar el hospedaje" });
    await updateExpense(deps(), favio, lodging, expense({ expenseDate: "2026-11-25", amount: "190" }));
    expect((await getExpenseReport(deps(), favio, id)).expenses[0]?.corrected).toBeNull();
  });
  it("keeps a receipt per expense while the report is a draft, and drops it with the expense", async () => {
    const { favio, saul, liz } = await people();
    const { id } = await startExpenseReport(deps(), favio, { weekOf: TODAY, cashAdvance: "" });
    const { id: lodging } = await addExpense(deps(), favio, id, expense({}));
    const { id: food } = await addExpense(deps(), favio, id, expense({ category: "food" }));

    await attachExpenseReceipt(deps(), favio, lodging, photo(1));
    await attachExpenseReceipt(deps(), favio, lodging, photo(2));
    await attachExpenseReceipt(deps(), favio, food, photo(3));
    expect((await expenseReceiptFile(deps(), liz, lodging)).bytes).toEqual(photo(2));
    await expect(expenseReceiptFile(deps(), saul, lodging)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(attachExpenseReceipt(deps(), saul, lodging, photo(4))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect((await getExpenseReport(deps(), favio, id)).expenses.every((row) => row.receiptId !== null)).toBe(
      true,
    );

    // The back of the invoice is optional, and goes wherever its front goes.
    await attachExpenseReceipt(deps(), favio, food, photo(6), "back");
    expect((await expenseReceiptFile(deps(), liz, food, "back")).bytes).toEqual(photo(6));
    expect((await expenseReceiptFile(deps(), liz, food)).bytes).toEqual(photo(3));
    await expect(expenseReceiptFile(deps(), saul, food, "back")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(expenseReceiptFile(deps(), liz, lodging, "back")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(expenseReceiptFile(deps(), liz, food, "side")).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    await removeExpense(deps(), favio, food);
    expect(await testDb.$count(storedFiles)).toBe(1);
    await attachExpenseReceipt(deps(), favio, lodging, photo(7), "back");
    await removeExpenseReceipt(deps(), favio, lodging, "back");
    expect((await expenseReceiptFile(deps(), liz, lodging)).bytes).toEqual(photo(2));
    await attachExpenseReceipt(deps(), favio, lodging, photo(7), "back");
    await removeExpenseReceipt(deps(), favio, lodging);
    expect(await testDb.$count(storedFiles)).toBe(0);
    await expect(attachExpenseReceipt(deps(), favio, lodging, photo(7), "back")).rejects.toMatchObject({
      details: { fieldErrors: { root: ["Primero sube la foto del frente de la factura."] } },
    });
    await attachExpenseReceipt(deps(), favio, lodging, photo(5));

    await submitExpenseReport(deps(), favio, id);
    await expect(attachExpenseReceipt(deps(), favio, lodging, photo(6))).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await returnExpenseReport(deps(), liz, id, { reason: "Corregir fecha" });
    await deleteExpenseReport(deps(), favio, id);
    expect(await testDb.$count(storedFiles)).toBe(0);
    expect(await testDb.$count(travelExpenses)).toBe(0);
  });

  it("keeps vehicles and each technician's monthly limit", async () => {
    const { favio, saul, liz, vehicleId } = await people();
    await expect(createVehicle(deps(), liz, { name: "2456-klm " })).rejects.toMatchObject({
      code: "DUPLICATE",
      details: { field: "name" },
    });
    await expect(createVehicle(deps(), favio, { name: "Toyota Hilux" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const { id: hilux } = await createVehicle(deps(), liz, {
      name: "Toyota Hilux",
      personInChargeId: saul.id,
    });
    const { id: old } = await createVehicle(deps(), liz, { name: "Nissan vieja" });
    await setVehicleActive(deps(), liz, old, false);
    await updateVehicle(deps(), liz, hilux, { name: "Toyota Hilux 3344-ABC", personInChargeId: saul.id });

    // The technician's own vehicle first; deactivated ones only when the expense already has them.
    expect((await expenseVehicleOptions(deps(), favio)).map((option) => option.id)).toEqual([
      vehicleId,
      hilux,
    ]);
    expect(await expenseVehicleOptions(deps(), saul, old)).toEqual([
      { id: hilux, name: "Toyota Hilux 3344-ABC (Saúl Ávila)" },
      { id: vehicleId, name: "2456-KLM (Favio Añez)" },
      { id: old, name: "Nissan vieja" },
    ]);
    // Administration adding an expense to Saúl's report sees his vehicle first.
    expect((await expenseVehicleOptions(deps(), liz, null, saul.id)).map((option) => option.id)).toEqual([
      hilux,
      vehicleId,
    ]);

    await setMonthlyLimit(deps(), liz, saul.id, { amount: "3500" });
    await expect(setMonthlyLimit(deps(), liz, liz.id, { amount: "100" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(setMonthlyLimit(deps(), favio, favio.id, { amount: "9000" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const { id } = await startExpenseReport(deps(), favio, { weekOf: TODAY, cashAdvance: "" });
    await addExpense(deps(), favio, id, expense({ amount: "5000" }));
    await submitExpenseReport(deps(), favio, id);

    expect(await listMonthlyLimits(deps(), liz)).toEqual({
      month: "2026-12-01",
      technicians: [
        {
          technician: { id: favio.id, name: "Favio Añez" },
          isDefault: true,
          limit: "4800.00",
          spent: "5000.00",
          remaining: "-200.00",
        },
        {
          technician: { id: saul.id, name: "Saúl Ávila" },
          isDefault: false,
          limit: "3500.00",
          spent: "0.00",
          remaining: "3500.00",
        },
      ],
    });
  });

  it("isn't sent while the week's first or last fuel load lacks the odometer", async () => {
    const { favio } = await people();
    const { id } = await startExpenseReport(deps(), favio, { weekOf: "2026-11-24", cashAdvance: "" });
    const fuel = (expenseDate: string, odometer = "") =>
      expense({ expenseDate, category: "fuel", amount: "200", odometer });
    await addExpense(deps(), favio, id, fuel("2026-11-24", "125000"));
    await addExpense(deps(), favio, id, fuel("2026-11-26"));
    await addExpense(deps(), favio, id, fuel("2026-11-28"));
    await expect(submitExpenseReport(deps(), favio, id)).rejects.toMatchObject({
      details: {
        fieldErrors: {
          root: [
            "Falta el kilometraje en la carga de combustible del 28/11/2026: la primera y la última carga de la semana lo llevan.",
          ],
        },
      },
    });
    // The load between them may go without it.
    const last = (await getExpenseReport(deps(), favio, id)).expenses.at(-1)!;
    await updateExpense(deps(), favio, last.id, fuel("2026-11-28", "125600"));
    await submitExpenseReport(deps(), favio, id);
    expect((await getExpenseReport(deps(), favio, id)).status).toBe("submitted");
  });

  it("adds up reports 14 and 15 from the reports already sent", async () => {
    const { favio, saul, liz, vehicleId } = await people();
    const week = async (
      technician: typeof favio,
      weekOf: string,
      expenses: Partial<ExpenseInput>[],
      send = true,
    ) => {
      const { id } = await startExpenseReport(deps(), technician, { weekOf, cashAdvance: "" });
      for (const values of expenses)
        await addExpense(deps(), technician, id, expense({ expenseDate: weekOf, ...values }));
      if (send) await submitExpenseReport(deps(), technician, id);
    };
    await week(favio, "2026-11-24", [
      { category: "fuel", amount: "400", odometer: "125000" },
      { category: "vehicle_repairs", amount: "1000", paidBy: "company", vehicleId },
    ]);
    await week(favio, "2026-12-01", [
      { category: "food", amount: "60" },
      { category: "vehicle_accessories", amount: "250", vehicleId },
    ]);
    await week(saul, "2026-12-02", [{ category: "lodging", amount: "300" }]);
    await week(saul, "2026-11-23", [{ category: "lodging", amount: "999" }], false);
    await setMonthlyLimit(deps(), liz, favio.id, { amount: "300" });

    const monthly = await travelAllowances(reportDeps(), liz, {});
    expect(
      monthly.rows.map((row) => [
        row.technician.name,
        row.periodStart,
        row.total,
        row.paidByCompany,
        row.limit,
        row.difference,
      ]),
    ).toEqual([
      ["Favio Añez", "2026-11-01", "400.00", "1000.00", "300.00", "-100.00"],
      ["Favio Añez", "2026-12-01", "310.00", "0.00", "300.00", "-10.00"],
      ["Saúl Ávila", "2026-12-01", "300.00", "0.00", "4800.00", "4500.00"],
    ]);
    expect(monthly.totals).toMatchObject({ total: "1010.00", paidByCompany: "1000.00" });
    expect(monthly.totals.categories).toMatchObject({
      fuel: "400.00",
      food: "60.00",
      vehicle_accessories: "250.00",
    });

    // A technician sees only their own, whatever the filter says.
    const own = await travelAllowances(reportDeps(), saul, { technician: favio.id, period: "week" });
    expect(own.rows.map((row) => [row.technician.name, row.periodStart, row.total, row.limit])).toEqual([
      ["Saúl Ávila", "2026-11-30", "300.00", null],
    ]);

    await expect(vehicleCosts(reportDeps(), favio, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    const costs = await vehicleCosts(reportDeps(), liz, { from: "2026-11-01" });
    expect(costs.rows).toEqual([
      {
        vehicle: { id: vehicleId, name: "2456-KLM" },
        personInCharge: "Favio Añez",
        month: "2026-11-01",
        repairs: "1000.00",
        accessories: "0.00",
        total: "1000.00",
        byTechnician: "0.00",
        byCompany: "1000.00",
      },
      {
        vehicle: { id: vehicleId, name: "2456-KLM" },
        personInCharge: "Favio Añez",
        month: "2026-12-01",
        repairs: "0.00",
        accessories: "250.00",
        total: "250.00",
        byTechnician: "250.00",
        byCompany: "0.00",
      },
    ]);
  });
  it("keeps the vehicle costs Agrosoil pays outside the reports, beside the reported ones", async () => {
    const { favio, liz, vehicleId } = await people();
    const yanine = await user("Yanine Paz", "admin");
    const cost = (values: object = {}) => ({
      costDate: "2026-12-02",
      category: "vehicle_repairs",
      vehicleId,
      amount: "650",
      controlCode: "F-881",
      description: "Cambio de aceite",
      ...values,
    });
    await expect(recordVehicleCost(costDeps(), favio, cost())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      recordVehicleCost(costDeps(), yanine, cost({ costDate: "2026-12-04" })),
    ).rejects.toMatchObject({
      details: { fieldErrors: { costDate: ["La fecha no puede ser posterior a hoy."] } },
    });
    const { id } = await recordVehicleCost(costDeps(), yanine, cost({ amount: "600,50" }));
    await updateVehicleCost(costDeps(), yanine, id, cost());
    await attachVehicleCostReceipt(costDeps(), yanine, id, photo(1));
    await attachVehicleCostReceipt(costDeps(), yanine, id, photo(2), "back");
    expect((await vehicleCostReceiptFile(costDeps(), liz, id, "back")).bytes).toEqual(photo(2));
    const { id: mistake } = await recordVehicleCost(
      costDeps(),
      yanine,
      cost({ category: "vehicle_accessories", amount: "90" }),
    );
    await expect(
      attachVehicleCostReceipt(costDeps(), yanine, mistake, photo(3), "back"),
    ).rejects.toMatchObject({
      details: { fieldErrors: { root: ["Primero sube la foto del frente de la factura."] } },
    });
    await removeVehicleCost(costDeps(), yanine, mistake);

    // One in a report sent shows beside it; a draft's doesn't yet.
    const { id: report } = await startExpenseReport(deps(), favio, { weekOf: "2026-11-30", cashAdvance: "" });
    await addExpense(
      deps(),
      favio,
      report,
      expense({ category: "vehicle_accessories", amount: "250", vehicleId }),
    );
    expect((await listVehicleCosts(costDeps(), liz)).map((row) => row.source)).toEqual(["direct"]);
    await submitExpenseReport(deps(), favio, report);
    const rows = await listVehicleCosts(costDeps(), liz);
    expect(rows.map((row) => [row.source, row.costDate, row.category, row.amount])).toEqual([
      ["direct", "2026-12-02", "vehicle_repairs", "650.00"],
      ["report", "2026-12-01", "vehicle_accessories", "250.00"],
    ]);
    expect(rows[0]).toMatchObject({ recorded: { byName: "Yanine Paz" }, controlCode: "F-881" });
    expect(rows[0]?.source === "direct" && rows[0].receiptId && rows[0].receiptBackId).toBeTruthy();
    expect(rows[1]).toMatchObject({ technicianName: "Favio Añez", reportId: report, paidBy: "technician" });

    // Report 15 adds them up as Agrosoil's; they never touch the allowance.
    const costs = await vehicleCosts(reportDeps(), liz, { from: "2026-12-01" });
    expect(costs.rows).toEqual([
      {
        vehicle: { id: vehicleId, name: "2456-KLM" },
        personInCharge: "Favio Añez",
        month: "2026-12-01",
        repairs: "650.00",
        accessories: "250.00",
        total: "900.00",
        byTechnician: "250.00",
        byCompany: "650.00",
      },
    ]);
    expect((await travelAllowances(reportDeps(), liz, {})).totals).toMatchObject({
      total: "250.00",
      paidByCompany: "0.00",
    });

    const actions = await testDb
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.actorId, yanine.id))
      .orderBy(auditLog.occurredAt);
    expect(actions.map((row) => row.action)).toEqual([
      "travel.record_vehicle_cost",
      "travel.update_vehicle_cost",
      "travel.attach_vehicle_cost_receipt",
      "travel.attach_vehicle_cost_receipt",
      "travel.record_vehicle_cost",
      "travel.remove_vehicle_cost",
    ]);
  });
});
