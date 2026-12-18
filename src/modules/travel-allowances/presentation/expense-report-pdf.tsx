import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { requireActor } from "@/modules/identity/presentation/current-user";
import type { CompanyProfile } from "@/shared/domain/company-profile";
import { isDomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { loadCompanyProfile } from "@/shared/presentation/company-profile";
import { fileSlug, formatDate, formatDateTime, formatMoney } from "@/shared/presentation/format";
import { notFoundAsNull } from "@/shared/presentation/not-found";
import { PDF_COLORS, PdfFields, PdfPage, PdfTable, pdfResponse, pdfStyles } from "@/shared/presentation/pdf";
import { getExpenseReport, type ExpenseReportView } from "../application/expense-report-use-cases";
import type { Signature, TravelExpense } from "../application/travel-ports";
import { EXPENSE_CATEGORIES, isVehicleCost, weekOf, type ExpenseCategory } from "../domain/expense-report";
import { expenseReportDeps } from "./travel-deps";
import { CATEGORY_LABELS, REPORT_STATUS_LOOK, weekdayName, weekLabel } from "./travel-labels";

function SignatureLine({
  title,
  name,
  signed,
}: {
  title: string;
  name: string | null;
  signed: Signature | null;
}) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <View style={{ height: 34 }} />
      <View style={{ alignSelf: "stretch", borderTopWidth: 0.75, borderColor: "#555", paddingTop: 3 }}>
        <Text style={[pdfStyles.bold, { textAlign: "center" }]}>{title}</Text>
        <Text style={{ textAlign: "center" }}>{name ?? " "}</Text>
        <Text style={[pdfStyles.muted, { textAlign: "center", fontSize: 7 }]}>
          {signed ? formatDateTime(signed.at) : " "}
        </Text>
      </View>
    </View>
  );
}

function TotalLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 }}>
      <Text style={strong ? pdfStyles.bold : undefined}>{label}</Text>
      <Text style={strong ? pdfStyles.bold : undefined}>{value}</Text>
    </View>
  );
}

function sumOf(expenses: readonly TravelExpense[], payer: TravelExpense["paidBy"]): string {
  return formatMoney(
    Money.sum(
      expenses
        .filter((expense) => expense.paidBy === payer)
        .map((expense) => Money.parse(expense.amount, "BOB")),
      "BOB",
    ).toDecimalString(),
  );
}

/** One section of the paper form: its own columns, every expense of the category and its total. */
function CategorySection({ category, expenses }: { category: ExpenseCategory; expenses: TravelExpense[] }) {
  const label = CATEGORY_LABELS[category];
  const invoice = (expense: TravelExpense) => expense.controlCode ?? "";
  // A correction by administration shows where the paper form had room for it: the observation.
  const note = (expense: TravelExpense) =>
    [
      expense.description,
      expense.corrected && `Corregido por ${expense.corrected.byName ?? "administración"}`,
    ]
      .filter(Boolean)
      .join(" · ");
  let table: { columns: Parameters<typeof PdfTable>[0]["columns"]; rows: string[][]; footer: string[] };
  if (isVehicleCost(category)) {
    table = {
      columns: [
        { header: "Fecha", width: "11%" },
        { header: "Vehículo", width: "17%" },
        { header: "Observación", width: "32%" },
        { header: "N° de factura o recibo", width: "16%" },
        { header: "Viáticos Bs", width: "12%", align: "right" },
        { header: "Agrosoil Bs", width: "12%", align: "right" },
      ],
      rows: expenses.map((expense) => [
        formatDate(expense.expenseDate),
        expense.vehicle?.name ?? "",
        note(expense),
        invoice(expense),
        expense.paidBy === "technician" ? formatMoney(expense.amount) : "",
        expense.paidBy === "company" ? formatMoney(expense.amount) : "",
      ]),
      footer: ["Total", "", "", "", sumOf(expenses, "technician"), sumOf(expenses, "company")],
    };
  } else if (category === "fuel") {
    table = {
      columns: [
        { header: "Fecha", width: "11%" },
        { header: "Observación", width: "35%" },
        { header: "N° de factura o recibo", width: "18%" },
        { header: "Kilometraje", width: "18%", align: "right" },
        { header: "Monto Bs", width: "18%", align: "right" },
      ],
      rows: expenses.map((expense) => [
        formatDate(expense.expenseDate),
        note(expense),
        invoice(expense),
        expense.odometer !== null ? `${expense.odometer.toLocaleString("es-BO")} km` : "",
        formatMoney(expense.amount),
      ]),
      footer: ["Total", "", "", "", sumOf(expenses, "technician")],
    };
  } else {
    // Food goes by day of the week, as the paper lists it.
    const day = (expense: TravelExpense) =>
      category === "food"
        ? `${weekdayName(expense.expenseDate)} ${formatDate(expense.expenseDate)}`
        : formatDate(expense.expenseDate);
    table = {
      columns: [
        { header: category === "food" ? "Día" : "Fecha", width: category === "food" ? "20%" : "11%" },
        { header: "Observación", width: category === "food" ? "44%" : "53%" },
        { header: "N° de factura o recibo", width: "18%" },
        { header: "Monto Bs", width: "18%", align: "right" },
      ],
      rows: expenses.map((expense) => [
        day(expense),
        note(expense),
        invoice(expense),
        formatMoney(expense.amount),
      ]),
      footer: ["Total", "", "", sumOf(expenses, "technician")],
    };
  }
  return (
    <View style={{ marginBottom: 2 }} wrap={expenses.length > 8}>
      <Text style={[pdfStyles.bold, { fontSize: 9.5, color: PDF_COLORS.green, marginBottom: 2 }]}>
        {label}
      </Text>
      <PdfTable columns={table.columns} rows={table.rows} footer={table.footer} />
    </View>
  );
}

/**
 * The weekly form to sign (D30, D68), laid out as administration's spreadsheet: the header, a section
 * per category with its expenses and total, what is reimbursed or returned, and the three signatures.
 */
export function ExpenseReportPdf({
  report,
  company,
}: {
  report: ExpenseReportView;
  company: CompanyProfile;
}) {
  const week = weekOf(report.weekStart);
  const { totals } = report;
  const balance = Money.parse(totals.balance, "BOB");
  const sections = EXPENSE_CATEGORIES.map((category) => ({
    category,
    expenses: report.expenses.filter((expense) => expense.category === category),
  })).filter((section) => section.expenses.length > 0);
  return (
    <PdfPage
      title="Informe de viáticos"
      subtitle={weekLabel(week.start, week.saturday)}
      stamp={report.status === "paid" ? null : REPORT_STATUS_LOOK[report.status].label.toUpperCase()}
      company={company}
      orientation="portrait"
    >
      <PdfFields
        items={[
          ["Técnico", report.technician.name],
          ["Cargo", report.position],
          ["Zona de trabajo", report.workZone],
          ["C.I.", report.technician.documentId],
        ]}
      />
      {sections.length === 0 ? (
        <Text style={[pdfStyles.muted, { marginBottom: 8 }]}>Sin gastos.</Text>
      ) : (
        sections.map((section) => <CategorySection key={section.category} {...section} />)
      )}
      <View style={{ flexDirection: "row", gap: 24 }} wrap={false}>
        <View style={{ flex: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={[pdfStyles.label, { marginBottom: 3 }]}>Liquidación</Text>
          <TotalLine label="Subtotal de viáticos" value={`Bs ${formatMoney(totals.subtotal)}`} />
          <TotalLine label="Efectivo adelantado" value={`Bs ${formatMoney(totals.cashAdvance)}`} />
          <TotalLine
            label={balance.isNegative() ? "Devuelve" : "A reembolsar"}
            value={`Bs ${formatMoney(balance.isNegative() ? balance.negate().toDecimalString() : totals.balance)}`}
            strong
          />
          {!Money.parse(totals.paidByCompany, "BOB").isZero() && (
            <TotalLine
              label="Pagado por Agrosoil (no se reembolsa)"
              value={`Bs ${formatMoney(totals.paidByCompany)}`}
            />
          )}
          {report.months.map((month) => (
            <Text key={month.month} style={[pdfStyles.muted, { marginTop: 3, fontSize: 7.5 }]}>
              Límite del mes {month.month.slice(5, 7)}/{month.month.slice(0, 4)}: Bs{" "}
              {formatMoney(month.limit)} · gastado Bs {formatMoney(month.spent)} · diferencia Bs{" "}
              {formatMoney(month.remaining)}
            </Text>
          ))}
        </View>
      </View>
      {report.observations && (
        <Text style={{ marginTop: 8 }}>
          <Text style={pdfStyles.bold}>Observaciones: </Text>
          {report.observations}
        </Text>
      )}
      <View style={{ flexDirection: "row", gap: 28, marginTop: 28 }} wrap={false}>
        <SignatureLine title="Ing." name={report.technician.name} signed={report.submitted} />
        <SignatureLine title="Aprobado" name={report.approved?.byName ?? null} signed={report.approved} />
        <SignatureLine title="Revisado y cancelado" name={report.paid?.byName ?? null} signed={report.paid} />
      </View>
      <Text style={{ color: PDF_COLORS.muted, fontSize: 7, marginTop: 10 }}>
        Montos en bolivianos. Lo pagado por Agrosoil no se reembolsa ni cuenta para el límite.
      </Text>
    </PdfPage>
  );
}

export async function expenseReportPdfResponse(reportId: string): Promise<Response> {
  const actor = await requireActor();
  // Another technician's report doesn't exist for them, as on its page.
  const report = await getExpenseReport(expenseReportDeps(getDb()), actor, reportId).catch(
    (error: unknown) => (isDomainError(error) && error.code === "FORBIDDEN" ? null : notFoundAsNull(error)),
  );
  if (!report) return new Response("No encontrado", { status: 404 });
  return pdfResponse(
    <ExpenseReportPdf report={report} company={await loadCompanyProfile()} />,
    `viaticos-${fileSlug(report.technician.name)}-${report.weekStart}.pdf`,
  );
}
