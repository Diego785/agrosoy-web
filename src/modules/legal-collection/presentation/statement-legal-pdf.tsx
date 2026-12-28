import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { Money } from "@/shared/domain/money";
import { formatDate, formatMoney, formatRate } from "@/shared/presentation/format";
import { PdfTable, pdfStyles } from "@/shared/presentation/pdf";
import type { LegalCaseSummary } from "../application/legal-ports";
import { agreementInterestText } from "./agreement-interest-text";
import { CASE_STATUS_LABELS, INSTALLMENT_KIND_LABELS, INSTALLMENT_STATUS_LABELS } from "./legal-labels";

/** The legal case on the statement PDF: its status, what is owed that day, and the agreement's installments still owed. */
export function LegalCasePdfSection({ legal }: { legal: LegalCaseSummary }) {
  const agreement = legal.agreement?.status === "active" ? legal.agreement : null;
  const pending = agreement?.installments.filter((installment) => installment.status !== "paid") ?? [];
  return (
    <View style={{ marginBottom: 12 }} wrap={false}>
      <Text style={[pdfStyles.bold, { fontSize: 10, marginBottom: 4 }]}>
        Cobranza legal · {CASE_STATUS_LABELS[legal.status]}
      </Text>
      {legal.status !== "settled" && (
        <Text style={{ marginBottom: 6 }}>
          Debe a la fecha US$ {formatMoney(legal.totalUsd)}: capital US$ {formatMoney(legal.capitalUsd)} e
          interés US$ {formatMoney(legal.interestUsd)}. Al tipo de cambio {formatRate(legal.exchangeRate)}, Bs{" "}
          {formatMoney(legal.totalBob)}.
        </Text>
      )}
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
