import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { requireActor } from "@/modules/identity/presentation/current-user";
import type { CompanyProfile } from "@/shared/domain/company-profile";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { loadCompanyProfile } from "@/shared/presentation/company-profile";
import { formatDate, formatLongDate, formatMoney, formatRate } from "@/shared/presentation/format";
import { notFoundAsNull } from "@/shared/presentation/not-found";
import { PDF_COLORS, PdfFields, PdfPage, PdfTable, pdfResponse, pdfStyles } from "@/shared/presentation/pdf";
import type { LegalCaseDetail } from "../application/legal-ports";
import { getLegalCase } from "../application/legal-use-cases";
import { agreementInterestText } from "./agreement-interest-text";
import { legalDeps } from "./legal-deps";
import { INSTALLMENT_KIND_LABELS, INSTALLMENT_STATUS_LABELS } from "./legal-labels";

/** The agreement's payment plan, to print and sign with the customer or attach to the file (D74). */
export function PaymentPlanPdf({ detail, company }: { detail: LegalCaseDetail; company: CompanyProfile }) {
  const agreement = detail.agreement!;
  const total = Money.parse(agreement.capitalUsd).add(Money.parse(agreement.interestUsd));
  const totalBob = ExchangeRate.parse(detail.exchangeRate).toBob(total);
  return (
    <PdfPage
      title="Plan de pagos"
      subtitle={`Acuerdo del ${formatLongDate(agreement.agreedOn)}`}
      stamp={agreement.status === "cancelled" ? "ANULADO" : null}
      company={company}
    >
      <PdfFields
        items={[
          ["Cliente", `${detail.customer.name} (${formatCustomerCode(detail.customer.code)})`],
          ["Campañas", detail.campaigns.map((campaign) => campaignLabel(campaign)).join(", ")],
          ["N.º de expediente", detail.fileNumber],
          ["Tipo de cambio", `Bs ${formatRate(detail.exchangeRate)} por US$`],
        ]}
      />
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
        {(
          [
            ["Capital", agreement.capitalUsd],
            ["Interés acordado", agreement.interestUsd],
            ["Total del acuerdo", total.toDecimalString()],
          ] as const
        ).map(([label, value]) => (
          <View
            key={label}
            style={{ flex: 1, borderWidth: 0.7, borderColor: "#bbb", borderRadius: 4, padding: 8 }}
          >
            <Text style={pdfStyles.label}>{label}</Text>
            <Text style={{ fontSize: 12, fontFamily: "Helvetica-Bold" }}>US$ {formatMoney(value)}</Text>
            {label === "Total del acuerdo" && (
              <Text style={pdfStyles.muted}>Bs {formatMoney(totalBob.toDecimalString())}</Text>
            )}
          </View>
        ))}
      </View>
      <Text style={{ fontSize: 8, lineHeight: 1.4, marginBottom: 10 }}>
        {agreementInterestText(agreement)}
      </Text>
      <PdfTable
        columns={[
          { header: "N.º", width: "7%" },
          { header: "Vence", width: "16%" },
          { header: "Tipo", width: "17%" },
          { header: "Cuota US$", width: "20%", align: "right" },
          { header: "Pagado US$", width: "20%", align: "right" },
          { header: "Estado", width: "20%" },
        ]}
        rows={agreement.installments.map((installment, index) => [
          String(index + 1),
          formatDate(installment.dueOn),
          INSTALLMENT_KIND_LABELS[installment.kind],
          formatMoney(installment.usdAmount),
          formatMoney(installment.paidUsd),
          INSTALLMENT_STATUS_LABELS[installment.status],
        ])}
        footer={[
          "",
          "",
          "Total",
          formatMoney(total.toDecimalString()),
          formatMoney(
            Money.parse(agreement.paidCapitalUsd)
              .add(Money.parse(agreement.paidInterestUsd))
              .toDecimalString(),
          ),
          "",
        ]}
      />
      <Text style={[pdfStyles.muted, { fontSize: 8, lineHeight: 1.4 }]}>
        Los pagos cubren primero las cuotas de capital y después las de interés. El interés del acuerdo se
        cuenta por día hasta el {formatDate(agreement.interestThrough)}; pagar antes no lo baja. Si después de
        esa fecha todavía hay capital pendiente, el interés vuelve a correr por día. Si el acuerdo se anula,
        se quita el interés de los días que todavía no pasaron y corre sobre lo que se deba.
      </Text>
      {agreement.notes && <Text style={{ fontSize: 8, marginTop: 6 }}>Notas: {agreement.notes}</Text>}
      <View style={{ flexDirection: "row", gap: 40, marginTop: 70 }}>
        {[detail.customer.name, company.legalName].map((name) => (
          <View
            key={name}
            style={{ flex: 1, borderTopWidth: 0.7, borderColor: PDF_COLORS.ink, paddingTop: 4 }}
          >
            <Text style={{ textAlign: "center", fontSize: 8 }}>{name}</Text>
          </View>
        ))}
      </View>
    </PdfPage>
  );
}

export async function paymentPlanPdfResponse(caseId: string): Promise<Response> {
  const actor = await requireActor();
  const detail = await getLegalCase(legalDeps(getDb()), actor, caseId).catch(notFoundAsNull);
  if (!detail?.agreement) return new Response("No encontrado", { status: 404 });
  return pdfResponse(
    <PaymentPlanPdf detail={detail} company={await loadCompanyProfile()} />,
    `plan-de-pagos-${detail.customer.code}.pdf`,
  );
}
