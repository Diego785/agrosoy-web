import { bolivianAmount } from "@/modules/collections/domain/interest";
import { Money } from "@/shared/domain/money";
import type { AgreementView } from "../application/legal-ports";
import { monthRange } from "../domain/legal-case";

const usd = (value: string) => `US$ ${bolivianAmount(Money.parse(value))}`;

/**
 * How the agreement's interest is made up, for the plan of payments and the statement: the interest
 * owed the day it was signed plus the months charged ahead, or the figure agreed and its reason.
 */
export function agreementInterestText(agreement: AgreementView): string {
  const months = agreement.months.length > 0 ? ` (${monthRange(agreement.months).replace(/^de /, "")})` : "";
  const parts = `${usd(agreement.interestOwedUsd)} a la fecha del acuerdo más ${usd(agreement.projectedUsd)} del acuerdo${months}`;
  return agreement.interestReason
    ? `Interés acordado ${usd(agreement.interestUsd)}: ${agreement.interestReason}. Calculado: ${parts}.`
    : `Interés: ${parts}.`;
}
