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
import type { Signature } from "../application/travel-ports";
import { EXPENSE_CATEGORIES, weekOf } from "../domain/expense-report";
import { expenseReportDeps } from "./travel-deps";
import { CATEGORY_LABELS, REPORT_STATUS_LOOK, weekLabel } from "./travel-labels";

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

/**
 * The weekly form to sign (D30, D68): the header, every expense, the totals per category and what is
 * reimbursed or returned, and the three signatures of the paper form.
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
  const categories = EXPENSE_CATEGORIES.filter(
    (category) => !Money.parse(report.categories[category], "BOB").isZero(),
  );
  return (
    <PdfPage
      title="Informe de viáticos"
      subtitle={weekLabel(week.start, week.saturday)}
      stamp={report.status === "paid" ? null : REPORT_STATUS_LOOK[report.status].label.toUpperCase()}
      company={company}
      orientation="landscape"
    >
      <PdfFields
        items={[
          ["Técnico", report.technician.name],
          ["Cargo", report.position],
          ["Zona de trabajo", report.workZone],
          ["C.I.", report.technician.documentId],
        ]}
      />
      <PdfTable
        columns={[
          { header: "Fecha", width: "9%" },
          { header: "Categoría", width: "17%" },
          { header: "Detalle", width: "24%" },
          { header: "N° de factura o recibo", width: "16%" },
          { header: "Vehículo / km", width: "14%" },
          { header: "Viáticos Bs", width: "10%", align: "right" },
          { header: "Agrosoil Bs", width: "10%", align: "right" },
        ]}
        rows={report.expenses.map((expense) => [
          formatDate(expense.expenseDate),
          CATEGORY_LABELS[expense.category],
          expense.description ?? "",
          expense.controlCode ?? "",
          [
            expense.vehicle?.name,
            expense.odometer !== null && `${expense.odometer.toLocaleString("es-BO")} km`,
          ]
            .filter(Boolean)
            .join(" · "),
          expense.paidBy === "technician" ? formatMoney(expense.amount) : "",
          expense.paidBy === "company" ? formatMoney(expense.amount) : "",
        ])}
        footer={["", "Total", "", "", "", formatMoney(totals.subtotal), formatMoney(totals.paidByCompany)]}
      />
      <View style={{ flexDirection: "row", gap: 24 }} wrap={false}>
        <View style={{ flex: 1 }}>
          <Text style={[pdfStyles.label, { marginBottom: 3 }]}>Por categoría (viáticos)</Text>
          {categories.map((category) => (
            <TotalLine
              key={category}
              label={CATEGORY_LABELS[category]}
              value={formatMoney(report.categories[category])}
            />
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[pdfStyles.label, { marginBottom: 3 }]}>Liquidación</Text>
          <TotalLine label="Subtotal de viáticos" value={`Bs ${formatMoney(totals.subtotal)}`} />
          <TotalLine label="Efectivo adelantado" value={`Bs ${formatMoney(totals.cashAdvance)}`} />
          <TotalLine
            label={balance.isNegative() ? "Devuelve" : "A reembolsar"}
            value={`Bs ${formatMoney(balance.isNegative() ? balance.negate().toDecimalString() : totals.balance)}`}
            strong
          />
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
