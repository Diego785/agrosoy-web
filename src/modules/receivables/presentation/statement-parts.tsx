import type { ReactNode } from "react";
import type { CompanyProfile } from "@/shared/domain/company-profile";
import { bankAccountLines, bankAccountsHeading } from "@/shared/presentation/bank-accounts";
import { Skeleton } from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import type { StatementSource, StatementTotalsView } from "../application/statement-view";

export function StatusBadge({ status }: { status: StatementTotalsView["status"] }) {
  return status === "owing" ? (
    <Badge variant="warning" className="print:border-current">
      Debe
    </Badge>
  ) : (
    <Badge variant="success" className="print:border-current">
      Cancelado
    </Badge>
  );
}

export function SourceNotice({ source }: { source: StatementSource }) {
  if (!source.label && !source.isPreview) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{source.label}</span>
      {source.campaignLabel && (
        <>
          <span aria-hidden>·</span>
          <span>{source.campaignLabel}</span>
        </>
      )}
      {source.isPreview && (
        <Badge variant="info" className="ml-1 print:border-current">
          Vista previa con datos de la planilla
        </Badge>
      )}
    </p>
  );
}

/** The accounts to pay into, under the statement as at the foot of its PDF (D26). */
export function PaymentAccounts({ company }: { company: CompanyProfile }) {
  const lines = bankAccountLines(company.bankAccounts);
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby="payment-accounts" className="rounded-xl border bg-card p-5 text-sm shadow-xs">
      <h3 id="payment-accounts" className="font-semibold">
        Cuentas para pagar
      </h3>
      <p className="mt-1 text-muted-foreground">{bankAccountsHeading(company)}</p>
      <ul className="mt-2 flex flex-col gap-1 font-medium tabular-nums">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

export function Figures({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{children}</dl>;
}

export function Figure({
  label,
  value,
  note,
  emphasis = false,
}: {
  label: string;
  value: string;
  /** A second line under the figure. */
  note?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 shadow-xs print:shadow-none ${emphasis ? "border-warning/40 bg-warning/8 print:bg-transparent" : "bg-card"}`}
    >
      <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">{value}</dd>
      {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

/** `SourceNotice` while it loads: the source, its campaign and the preview badge. */
export function SourceNoticeSkeleton() {
  return (
    <div aria-hidden className="flex h-5 flex-wrap items-center gap-2">
      <Skeleton className="h-3.5 w-40" />
      <Skeleton className="h-3.5 w-20" />
      <Skeleton className="h-5 w-56 rounded-full" />
    </div>
  );
}

/** `Figures` with four `Figure` cards while they load. */
export function StatementFiguresSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs">
          <Skeleton className="my-0.5 h-3 w-20" />
          <Skeleton className="my-0.5 h-6 w-28" />
        </div>
      ))}
    </div>
  );
}
