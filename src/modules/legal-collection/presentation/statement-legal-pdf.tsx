import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { Money } from "@/shared/domain/money";
import { formatDate, formatMoney } from "@/shared/presentation/format";
import { PdfTable, pdfStyles } from "@/shared/presentation/pdf";
import type { statementLegalCase } from "../application/legal-use-cases";
import { agreementInterestText } from "./agreement-interest-text";
import { CASE_STATUS_LABELS, INSTALLMENT_KIND_LABELS, INSTALLMENT_STATUS_LABELS } from "./legal-labels";

type StatementLegal = NonNullable<Awaited<ReturnType<typeof statementLegalCase>>>;

/** The legal case on the statement PDF: its status, and the agreement's installments still owed. */
export function LegalCasePdfSection({ legal }: { legal: StatementLegal }) {
  const agreement = legal.detail?.agreement?.status === "active" ? legal.detail.agreement : null;
  const pending = agreement?.installments.filter((installment) => installment.status !== "paid") ?? [];
  return (
    <View style={{ marginBottom: 12 }} wrap={false}>
      <Text style={[pdfStyles.bold, { fontSize: 10, marginBottom: 4 }]}>
        Cobranza legal · {CASE_STATUS_LABELS[legal.status]}
      </Text>
      {agreement && (
        <>
          <Text style={{ marginBottom: 6 }}>
            Acuerdo de pago del {formatDate(agreement.agreedOn)}: capital US${" "}
            {formatMoney(agreement.capitalUsd)} e interés US$ {formatMoney(agreement.interestUsd)}. Los pagos
            cubren primero el capital.
          </Text>
          <Text style={[pdfStyles.muted, { fontSize: 8, marginBottom: 6 }]}>
            {agreementInterestText(agreement)}
          </Text>
          {pending.length > 0 && (
            <PdfTable
              columns={[
                { header: "Cuota vence", width: "25%" },
                { header: "Tipo", width: "25%" },
                { header: "Saldo US$", width: "25%", align: "right" },
                { header: "Estado", width: "25%" },
              ]}
              rows={pending.map((installment) => [
                formatDate(installment.dueOn),
                INSTALLMENT_KIND_LABELS[installment.kind],
                formatMoney(
                  Money.parse(installment.usdAmount)
                    .subtract(Money.parse(installment.paidUsd))
                    .toDecimalString(),
                ),
                INSTALLMENT_STATUS_LABELS[installment.status],
              ])}
            />
          )}
        </>
      )}
    </View>
  );
}
