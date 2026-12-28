import { GavelIcon } from "lucide-react";
import Link from "next/link";
import type { Actor } from "@/shared/application/actor";
import { getDb } from "@/shared/infrastructure/db/client";
import { formatDate, formatUsd } from "@/shared/presentation/format";
import { statementLegalCase } from "../application/legal-use-cases";
import { legalDeps } from "./legal-deps";
import { agreementInterestText } from "./agreement-interest-text";
import { CASE_STATUS_LABELS, INSTALLMENT_KIND_LABELS } from "./legal-labels";
import { legalCasePath } from "./legal-routes";

/** The customer's legal case for their statement, or null without one (D74). */
export function legalCaseForStatement(actor: Actor, customerId: string) {
  return statementLegalCase(legalDeps(getDb()), actor, customerId);
}

/**
 * Above the statement: that the customer is in legal collection and where the case stands; with the
 * permission, the agreement and its next installments too.
 */
export async function LegalCaseNotice({ actor, customerId }: { actor: Actor; customerId: string }) {
  const legal = await legalCaseForStatement(actor, customerId);
  if (!legal) return null;
  const { status, detail } = legal;
  const agreement = detail?.agreement?.status === "active" ? detail.agreement : null;
  const pending = agreement?.installments.filter((installment) => installment.status !== "paid") ?? [];
  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/8 px-5 py-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <GavelIcon aria-hidden className="size-4" />
        <span className="font-semibold">
          {status === "settled" ? "Tuvo un caso de cobranza legal" : "Cliente en cobranza legal"}
        </span>
        <span className="text-muted-foreground">{CASE_STATUS_LABELS[status]}</span>
        {detail && (
          <Link
            href={legalCasePath(detail.id)}
            className="ml-auto font-medium text-primary hover:underline print:hidden"
          >
            Ver el caso
          </Link>
        )}
      </div>
      {agreement && (
        <div className="flex flex-col gap-1">
          <span>
            Acuerdo del {formatDate(agreement.agreedOn)}: capital {formatUsd(agreement.capitalUsd)} e interés{" "}
            {formatUsd(agreement.interestUsd)}. Los pagos cubren primero el capital.
          </span>
          <span className="text-xs text-muted-foreground">{agreementInterestText(agreement)}</span>
          {pending.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
              {pending.slice(0, 4).map((installment, index) => (
                <li
                  key={index}
                  className={installment.status === "overdue" ? "font-medium text-destructive" : ""}
                >
                  {formatDate(installment.dueOn)} · {INSTALLMENT_KIND_LABELS[installment.kind]}{" "}
                  {formatUsd(installment.usdAmount)}
                  {installment.status === "overdue" && " (vencida)"}
                </li>
              ))}
              {pending.length > 4 && <li>y {pending.length - 4} más</li>}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
