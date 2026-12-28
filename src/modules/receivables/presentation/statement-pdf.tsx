import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { identificationText } from "@/modules/customers/presentation/customer-labels";
import type { CompanyProfile } from "@/shared/domain/company-profile";
import { Money } from "@/shared/domain/money";
import { bankAccountLines, bankAccountsHeading } from "@/shared/presentation/bank-accounts";
import { loadCompanyProfile } from "@/shared/presentation/company-profile";
import {
  fileSlug,
  formatDate,
  formatMoney,
  formatPrice,
  formatQuantity,
  formatRate,
} from "@/shared/presentation/format";
import { PDF_COLORS, PdfFields, PdfPage, PdfTable, pdfResponse, pdfStyles } from "@/shared/presentation/pdf";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { legalCaseForStatement } from "@/modules/legal-collection/presentation/statement-legal";
import { LegalCasePdfSection } from "@/modules/legal-collection/presentation/statement-legal-pdf";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { notFoundAsNull } from "@/shared/presentation/not-found";
import { customerStatement } from "../application/statement-use-cases";
import type { CustomerStatementView } from "../application/statement-view";
import { statementDeps } from "./statement-deps";
import {
  bolivianBalanceNote,
  CREDIT_KINDS,
  describeLine,
  documentLabel,
  invoiceLabel,
  withRunningBalance,
} from "./statement-text";

const STATUS_LABELS = { owing: "Debe", settled: "Cancelado" } as const;

/** The customer statement to send: totals, per campaign, age of the debt and every movement. */
export function StatementPdf({
  statement,
  scope,
  asOf,
  company,
  legal,
}: {
  statement: CustomerStatementView;
  /** The customer's legal case, when they have one (D74). */
  legal?: Parameters<typeof LegalCasePdfSection>[0]["legal"] | null;
  /** "Todas las campañas" or "Campaña Verano 2026". */
  scope: string;
  asOf: string;
  company: CompanyProfile;
}) {
  const { totals, bolivian } = statement;
  const hasOther = !Money.parse(totals.other).isZero();
  const accounts = bankAccountLines(company.bankAccounts);

  return (
    <PdfPage title="ESTADO DE CUENTA" subtitle={`${scope} · al ${formatDate(asOf)}`} company={company}>
      <View style={{ gap: 2, marginBottom: 10 }}>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 14 }}>{statement.customerName}</Text>
        {statement.customerIdentification && (
          <Text>{identificationText(statement.customerIdentification)}</Text>
        )}
      </View>
      <PdfFields
        items={[
          ["Entregas", `US$ ${formatMoney(totals.delivered)}`],
          ["Pagos", `US$ ${formatMoney(totals.paid)}`],
          ["Devoluciones", `US$ ${formatMoney(totals.returned)}`],
          ...(hasOther ? [["Cargos y otros", `US$ ${formatMoney(totals.other)}`] as [string, string]] : []),
          ["Deuda", `US$ ${formatMoney(totals.balance)} · ${STATUS_LABELS[totals.status]}`],
          ...(bolivian
            ? [["Deuda en bolivianos", `Bs ${formatMoney(bolivian.balance)}`] as [string, string]]
            : []),
          ...(statement.overdue && Money.parse(statement.overdue).isPositive()
            ? [["Vencida", `US$ ${formatMoney(statement.overdue)}`] as [string, string]]
            : []),
        ]}
      />

      {legal && <LegalCasePdfSection legal={legal} />}

      {statement.aging && totals.status === "owing" && (
        <PdfFields
          items={[
            ["Hasta 30 días", `US$ ${formatMoney(statement.aging.upTo30)}`],
            ["31 a 60 días", `US$ ${formatMoney(statement.aging.upTo60)}`],
            ["61 a 90 días", `US$ ${formatMoney(statement.aging.upTo90)}`],
            ["Más de 90 días", `US$ ${formatMoney(statement.aging.over90)}`],
          ]}
        />
      )}

      {statement.byCampaign && statement.byCampaign.length > 0 && (
        <PdfTable
          columns={[
            { header: "Campaña", width: "20%" },
            { header: "Entrega", width: "13%", align: "right" },
            { header: "Pago", width: "13%", align: "right" },
            { header: "Dev.", width: "12%", align: "right" },
            { header: "Otros", width: "12%", align: "right" },
            { header: "Saldo", width: "14%", align: "right" },
            { header: "Vence", width: "16%" },
          ]}
          rows={statement.byCampaign.map((campaign) => [
            campaignLabel(campaign),
            formatMoney(campaign.totals.delivered),
            formatMoney(campaign.totals.paid),
            formatMoney(campaign.totals.returned),
            formatMoney(campaign.totals.other),
            Money.parse(campaign.interestOwed).isPositive()
              ? `${formatMoney(campaign.totals.balance)} (int. ${formatMoney(campaign.interestOwed)})`
              : formatMoney(campaign.totals.balance),
            Money.parse(campaign.overdue).isPositive()
              ? `${formatDate(campaign.dueOn)} (vencida)`
              : formatDate(campaign.dueOn),
          ])}
        />
      )}

      <View>
        <Text style={[pdfStyles.label, { marginBottom: 4 }]}>Detalle</Text>
        <PdfTable
          columns={[
            { header: "Fecha", width: "10%" },
            { header: "Documento", width: "12%" },
            { header: "Detalle", width: "27%" },
            { header: "Cant.", width: "7%", align: "right" },
            { header: "Precio", width: "8%", align: "right" },
            { header: "T/C", width: "7%", align: "right" },
            { header: "Entrega / cargo", width: "10%", align: "right" },
            { header: "Pago / dev.", width: "9%", align: "right" },
            { header: "Saldo", width: "10%", align: "right" },
          ]}
          rows={withRunningBalance(statement.lines).map(({ line, balance }) => {
            const { text, note } = describeLine(line);
            const isCredit = CREDIT_KINDS.has(line.kind);
            const invoice = invoiceLabel(line);
            return [
              line.date ? formatDate(line.date) : "—",
              invoice ? `${documentLabel(line)}\n${invoice}` : documentLabel(line),
              note ? `${text}\n${note}` : text,
              line.quantity ? formatQuantity(line.quantity) : "",
              line.unitPrice ? formatPrice(line.unitPrice) : "",
              line.exchangeRate ? formatRate(line.exchangeRate) : "",
              isCredit ? "" : formatMoney(line.amount),
              isCredit ? formatMoney(line.amount) : "",
              formatMoney(balance),
            ];
          })}
          footer={[
            "Total",
            "",
            "",
            "",
            "",
            "",
            formatMoney(Money.parse(totals.delivered).add(Money.parse(totals.other)).toDecimalString()),
            formatMoney(Money.parse(totals.paid).add(Money.parse(totals.returned)).toDecimalString()),
            formatMoney(totals.balance),
          ]}
        />
        {bolivian && (
          <View wrap={false} style={{ alignItems: "flex-end", marginTop: -4, marginBottom: 12, gap: 2 }}>
            <Text style={pdfStyles.bold}>Saldo en bolivianos: Bs {formatMoney(bolivian.balance)}</Text>
            <Text style={{ fontSize: 7, color: PDF_COLORS.muted }}>{bolivianBalanceNote(bolivian)}</Text>
          </View>
        )}
      </View>

      {accounts.length > 0 && (
        <View wrap={false} style={{ borderTopWidth: 0.5, borderColor: "#999", paddingTop: 6 }}>
          <Text style={[pdfStyles.label, { marginBottom: 3 }]}>Cuentas para pagar</Text>
          <Text style={{ marginBottom: 2 }}>{bankAccountsHeading(company)}</Text>
          {accounts.map((line) => (
            <Text key={line} style={[pdfStyles.bold, { lineHeight: 1.5 }]}>
              {line}
            </Text>
          ))}
        </View>
      )}
    </PdfPage>
  );
}

/** A customer's statement as a PDF, for every campaign or one; 404 when the customer doesn't exist. */
export async function statementPdfResponse(customerId: string, campaignId: string | null): Promise<Response> {
  const actor = await requireActor();
  const statement = await customerStatement(statementDeps(), actor, customerId, {
    campaignId: campaignId ?? undefined,
  }).catch(notFoundAsNull);
  if (!statement) return new Response("No encontrado", { status: 404 });
  const campaign = statement.campaigns.find((option) => option.id === campaignId);
  const scope = campaign ? `Campaña ${campaignLabel(campaign)}` : "Todas las campañas";
  const today = todayInBolivia();
  const legal = await legalCaseForStatement(actor, statement.customerId);
  return pdfResponse(
    <StatementPdf
      statement={statement}
      scope={scope}
      asOf={today}
      company={await loadCompanyProfile()}
      legal={legal}
    />,
    `estado-de-cuenta-${fileSlug(statement.customerName)}-${today}.pdf`,
  );
}
