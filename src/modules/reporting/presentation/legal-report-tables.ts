import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import type { LegalCaseSummary } from "@/modules/legal-collection/application/legal-ports";
import type { CaseStatus } from "@/modules/legal-collection/domain/legal-case";
import { CASE_STATUS_LABELS } from "@/modules/legal-collection/presentation/legal-labels";
import { Money } from "@/shared/domain/money";
import type { ReportColumn, ReportRow, ReportSection } from "./report-table";

const COLUMNS: ReportColumn[] = [
  { key: "customer", label: "Cliente", kind: "text" },
  { key: "technician", label: "Técnico", kind: "text" },
  { key: "campaigns", label: "Campañas", kind: "text" },
  { key: "openedOn", label: "Pasó a legal", kind: "date" },
  { key: "fileNumber", label: "Expediente", kind: "text" },
  { key: "capital", label: "Capital", kind: "money" },
  { key: "interest", label: "Interés", kind: "money" },
  { key: "total", label: "Debe", kind: "money" },
  { key: "agreedOn", label: "Acuerdo", kind: "date" },
  { key: "interestToDate", label: "Interés a la fecha", kind: "money" },
  { key: "agreementInterest", label: "Interés del acuerdo", kind: "money" },
  { key: "agreed", label: "Acordado", kind: "money" },
  { key: "paid", label: "Pagado del acuerdo", kind: "money" },
  { key: "overdue", label: "Cuotas vencidas", kind: "integer" },
  { key: "next", label: "Próxima cuota", kind: "date" },
];

const MONEY_KEYS = [
  "capital",
  "interest",
  "total",
  "interestToDate",
  "agreementInterest",
  "agreed",
  "paid",
] as const;

/** The status sections in the order administration works them: broken agreements first. */
const ORDER: readonly CaseStatus[] = ["defaulted", "agreement", "in_progress", "settled"];

function chargedAhead(agreement: NonNullable<LegalCaseSummary["agreement"]>): Money {
  const ahead = Money.parse(agreement.interestUsd).subtract(Money.parse(agreement.interestOwedUsd));
  return ahead.isPositive() ? ahead : Money.zero();
}

function row(summary: LegalCaseSummary): ReportRow {
  const agreement = summary.agreement;
  return {
    customer: summary.customer.name,
    technician: summary.customer.technicianName ?? "Sin técnico",
    campaigns: summary.campaigns.map((campaign) => campaignLabel(campaign)).join(", "),
    openedOn: summary.openedOn,
    fileNumber: summary.fileNumber,
    capital: summary.capitalUsd,
    interest: summary.interestUsd,
    total: summary.totalUsd,
    agreedOn: agreement?.agreedOn ?? null,
    interestToDate: agreement?.interestOwedUsd ?? null,
    // What was charged ahead: the interest agreed beyond what was owed, never below zero.
    agreementInterest: agreement ? chargedAhead(agreement).toDecimalString() : null,
    agreed: agreement
      ? Money.parse(agreement.capitalUsd).add(Money.parse(agreement.interestUsd)).toDecimalString()
      : null,
    paid: agreement
      ? Money.parse(agreement.paidCapitalUsd).add(Money.parse(agreement.paidInterestUsd)).toDecimalString()
      : null,
    overdue: summary.status === "agreement" ? summary.overdueInstallments : null,
    next: summary.status === "agreement" ? (summary.nextInstallment?.dueOn ?? null) : null,
  };
}

/** Report 16 as tables: one per case status, each with its totals. */
export function legalCollectionSections(cases: readonly LegalCaseSummary[]): ReportSection[] {
  return ORDER.flatMap((status) => {
    const rows = cases.filter((summary) => summary.status === status).map(row);
    if (rows.length === 0) return [];
    const totals: ReportRow = { customer: "Total" };
    for (const key of MONEY_KEYS) {
      totals[key] = Money.sum(
        rows.flatMap((item) => (item[key] ? [Money.parse(String(item[key]))] : [])),
      ).toDecimalString();
    }
    return [
      {
        title: CASE_STATUS_LABELS[status],
        columns: COLUMNS,
        rows,
        totals: rows.length > 1 ? totals : undefined,
      },
    ];
  });
}
