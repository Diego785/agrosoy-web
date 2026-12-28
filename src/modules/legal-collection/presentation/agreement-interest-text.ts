import { bolivianAmount } from "@/modules/collections/domain/interest";
import { Money } from "@/shared/domain/money";
import { formatDate } from "@/shared/presentation/format";
import type { AgreementView } from "../application/legal-ports";

const usd = (value: string) => `US$ ${bolivianAmount(Money.parse(value))}`;

/**
 * How the agreement's interest is made up, for the plan of payments and the statement: the interest
 * owed the day it was signed plus the days charged ahead, or the figure agreed and its reason.
 */
export function agreementInterestText(agreement: AgreementView): string {
  const until =
    agreement.periods.length > 0 ? ` (por día, hasta el ${formatDate(agreement.interestThrough)})` : "";
  const parts = `${usd(agreement.interestOwedUsd)} a la fecha del acuerdo más ${usd(agreement.projectedUsd)} del acuerdo${until}`;
  return agreement.interestReason
    ? `Interés acordado ${usd(agreement.interestUsd)}: ${agreement.interestReason}. Calculado: ${parts}.`
    : `Interés: ${parts}.`;
}
