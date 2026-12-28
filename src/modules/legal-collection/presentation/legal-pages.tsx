import { GavelIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { monthName } from "@/modules/collections/domain/interest";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { customerPath } from "@/modules/customers/presentation/customer-routes";
import { DocumentPhoto } from "@/modules/files/presentation/document-photo";
import { PhotoButtons } from "@/modules/files/presentation/photo-buttons";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { customerStatementPath } from "@/modules/receivables/presentation/statement-routes";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatMoney, formatUsd } from "@/shared/presentation/format";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
import { notFoundAsNull } from "@/shared/presentation/not-found";
import { PdfActions } from "@/shared/presentation/pdf-actions";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import {
  CardListSkeleton,
  FiltersSkeleton,
  Loading,
  Skeleton,
  TableSkeleton,
} from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import type {
  AgreementView,
  InstallmentView,
  LegalCaseDetail,
  LegalCaseSummary,
} from "../application/legal-ports";
import {
  agreementStart,
  caseCustomerOptions,
  getLegalCase,
  listLegalCases,
  owedCampaigns,
} from "../application/legal-use-cases";
import { memorialPhotoOf } from "../application/memorial-photo";
import { attachMemorialPhotoAction, removeMemorialPhotoAction } from "./legal-actions";
import { legalDeps, memorialPhotoDeps } from "./legal-deps";
import {
  AgreementForm,
  CancelAgreementButton,
  CloseCaseButton,
  EditCaseButton,
  OpenCaseForm,
  PastInterestForm,
} from "./legal-forms";
import {
  CASE_STATUS_LABELS,
  CASE_STATUS_VARIANTS,
  INSTALLMENT_KIND_LABELS,
  INSTALLMENT_STATUS_LABELS,
  INSTALLMENT_STATUS_VARIANTS,
} from "./legal-labels";
import { LEGAL_CASES_PATH, legalCasePath, memorialPhotoPath, paymentPlanPdfPath } from "./legal-routes";
import { monthRange } from "../domain/legal-case";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export function CaseStatusBadge({ status }: { status: LegalCaseSummary["status"] }) {
  return <Badge variant={CASE_STATUS_VARIANTS[status]}>{CASE_STATUS_LABELS[status]}</Badge>;
}

function InstallmentBadge({ status }: { status: InstallmentView["status"] }) {
  return <Badge variant={INSTALLMENT_STATUS_VARIANTS[status]}>{INSTALLMENT_STATUS_LABELS[status]}</Badge>;
}

/** "Vencida: 1 cuota" or the next installment's date and amount. */
function InstallmentsCell({ summary }: { summary: LegalCaseSummary }) {
  if (summary.status !== "agreement") return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col">
      {summary.overdueInstallments > 0 && (
        <span className="font-medium text-destructive">
          {summary.overdueInstallments === 1
            ? "1 cuota vencida"
            : `${summary.overdueInstallments} cuotas vencidas`}
        </span>
      )}
      {summary.nextInstallment && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {summary.overdueInstallments > 0 ? "Desde el " : "Próxima: "}
          {formatDate(summary.nextInstallment.dueOn)} · {formatUsd(summary.nextInstallment.usdAmount)}
        </span>
      )}
    </span>
  );
}

const campaignsText = (summary: LegalCaseSummary) =>
  summary.campaigns.map((campaign) => campaignLabel(campaign)).join(", ");

/** The legal department's cases (D74), overdue installments first. */
export async function LegalCasesTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const { status, cases } = await listLegalCases(legalDeps(getDb()), actor, { status: first(params.status) });

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={LEGAL_CASES_PATH} className="flex flex-wrap items-center gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Estado">
          <NativeSelectOption value="open">Abiertos</NativeSelectOption>
          <NativeSelectOption value="in_progress">En proceso</NativeSelectOption>
          <NativeSelectOption value="agreement">Con acuerdo</NativeSelectOption>
          <NativeSelectOption value="defaulted">Acuerdo incumplido</NativeSelectOption>
          <NativeSelectOption value="settled">Cerrados</NativeSelectOption>
          <NativeSelectOption value="all">Todos</NativeSelectOption>
        </NativeSelect>
      </LiveFilterForm>
      {cases.length === 0 ? (
        <EmptyState
          icon={<GavelIcon />}
          title={status === "open" ? "No hay casos abiertos" : "Sin resultados"}
        >
          {status === "open"
            ? "Abre un caso cuando un cliente pase al departamento legal."
            : "Prueba con otro estado."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Campañas</TableHead>
                  <TableHead className="text-right">Debe (US$)</TableHead>
                  <TableHead>Cuotas</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.map((summary) => (
                  <TableRow key={summary.id}>
                    <TableCell>
                      <Link href={legalCasePath(summary.id)} className="font-medium hover:text-primary">
                        {summary.customer.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {formatCustomerCode(summary.customer.code)}
                        {summary.customer.technicianName && ` · ${summary.customer.technicianName}`}
                        {summary.fileNumber && ` · Exp. ${summary.fileNumber}`}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{campaignsText(summary)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(summary.totalUsd)}
                    </TableCell>
                    <TableCell>
                      <InstallmentsCell summary={summary} />
                    </TableCell>
                    <TableCell>
                      <CaseStatusBadge status={summary.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </WideOnly>
          <CardList label="Casos de cobranza legal">
            {cases.map((summary) => (
              <CardListItem key={summary.id}>
                <div className="flex items-center justify-between gap-3">
                  <Link href={legalCasePath(summary.id)} className="min-w-0 truncate font-medium">
                    {summary.customer.name}
                  </Link>
                  <CaseStatusBadge status={summary.status} />
                </div>
                <span className="text-xs text-muted-foreground">{campaignsText(summary)}</span>
                <CardField label="Debe">
                  <span className="font-medium">{formatUsd(summary.totalUsd)}</span>
                </CardField>
                {summary.status === "agreement" && <InstallmentsCell summary={summary} />}
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

export function LegalCasesTableSkeleton() {
  return (
    <Loading label="Cargando casos">
      <FiltersSkeleton search={false} selects={1} />
      <TableSkeleton
        columns={[
          { shape: "text" },
          { shape: "short" },
          { shape: "short", align: "right" },
          { shape: "short" },
          { shape: "badge" },
        ]}
      />
      <CardListSkeleton lines={3} />
    </Loading>
  );
}

/** The form to open a case; choosing the customer reloads it with the campaigns they owe in. */
export async function NewLegalCase({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const deps = legalDeps(getDb());
  const customers = await caseCustomerOptions(deps, actor);
  const chosen = customers.find((customer) => customer.id === first(params.customer));
  const owed = chosen ? await owedCampaigns(deps, actor, chosen.id) : null;
  return (
    <OpenCaseForm
      key={chosen?.id ?? ""}
      customers={customers}
      customerId={chosen?.id ?? ""}
      campaigns={owed?.campaigns ?? []}
      openCaseId={owed?.openCaseId ?? null}
      today={todayInBolivia()}
    />
  );
}

export function NewLegalCaseSkeleton() {
  return (
    <Loading label="Cargando formulario" className="max-w-3xl gap-6">
      <FormSectionSkeleton>
        <Skeleton className="my-0.5 h-3.5 w-16" />
        <Skeleton className="h-9 w-full rounded-lg" />
      </FormSectionSkeleton>
    </Loading>
  );
}

function Section({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
        <h3 id={id} className="text-sm font-semibold">
          {title}
        </h3>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Item({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">
        {children || <span className="font-normal text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

function InstallmentsTable({ agreement }: { agreement: AgreementView }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">N.º</TableHead>
          <TableHead>Vence</TableHead>
          <TableHead>Tipo</TableHead>
          <TableHead className="text-right">Cuota (US$)</TableHead>
          <TableHead className="text-right">Pagado (US$)</TableHead>
          <TableHead>Estado</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {agreement.installments.map((installment, index) => (
          <TableRow key={index}>
            <TableCell className="text-muted-foreground tabular-nums">{index + 1}</TableCell>
            <TableCell className="tabular-nums">{formatDate(installment.dueOn)}</TableCell>
            <TableCell>{INSTALLMENT_KIND_LABELS[installment.kind]}</TableCell>
            <TableCell className="text-right tabular-nums">{formatMoney(installment.usdAmount)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatMoney(installment.paidUsd)}</TableCell>
            <TableCell>
              <InstallmentBadge status={installment.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AgreementFigures({ agreement }: { agreement: AgreementView }) {
  const givenBack = agreement.givenBackUsd ? Money.parse(agreement.givenBackUsd) : Money.zero();
  const reshared = agreement.months.some((month) => month.chargedUsd !== month.computedUsd);
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <Item label="Fecha del acuerdo">
          <span className="tabular-nums">{formatDate(agreement.agreedOn)}</span>
        </Item>
        <Item label="Capital">
          <span className="tabular-nums">{formatUsd(agreement.capitalUsd)}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            pagado {formatUsd(agreement.paidCapitalUsd)}
          </span>
        </Item>
        <Item label="Interés acordado">
          <span className="tabular-nums">{formatUsd(agreement.interestUsd)}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            pagado {formatUsd(agreement.paidInterestUsd)}
          </span>
        </Item>
        <Item label="Interés del acuerdo hasta">
          {monthName(agreement.interestThrough)}
          <span className="block text-xs font-normal text-muted-foreground">
            después corre el interés mensual si todavía debe
          </span>
        </Item>
        {agreement.notes && (
          <Item label="Notas" className="sm:col-span-4">
            <span className="font-normal whitespace-pre-line">{agreement.notes}</span>
          </Item>
        )}
        {agreement.status === "cancelled" && (
          <Item label="Anulado" className="sm:col-span-4">
            <span className="font-normal">
              {agreement.cancelledOn && formatDate(agreement.cancelledOn)} · {agreement.cancelReason}
            </span>
          </Item>
        )}
      </dl>
      <div className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm sm:max-w-xl">
        <div className="flex justify-between gap-3">
          <span>Interés a la fecha del acuerdo</span>
          <span className="tabular-nums">{formatUsd(agreement.interestOwedUsd)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span>Interés del acuerdo{agreement.months.length > 0 && ` ${monthRange(agreement.months)}`}</span>
          <span className="tabular-nums">{formatUsd(agreement.projectedUsd)}</span>
        </div>
        {agreement.months.length > 0 && (
          <details className="text-muted-foreground">
            <summary className="cursor-pointer text-xs">Ver mes por mes</summary>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs">
              {agreement.months.map((month) => (
                <li key={month.month} className="flex justify-between gap-3">
                  <span>
                    {monthName(month.month)} · sobre {formatUsd(month.baseUsd)}
                  </span>
                  <span className="tabular-nums">
                    {formatUsd(month.computedUsd)}
                    {reshared && ` (cobrado ${formatUsd(month.chargedUsd)})`}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {agreement.interestReason && (
          <p className="border-t pt-1 text-xs">
            Se acordó {formatUsd(agreement.interestUsd)}: {agreement.interestReason}
          </p>
        )}
        {givenBack.isPositive() && (
          <p className="border-t pt-1 text-xs">
            Al anularlo se quitó {formatUsd(givenBack.toDecimalString())} del interés de los meses que todavía
            no habían pasado.
          </p>
        )}
      </div>
    </div>
  );
}

/** A legal case: its campaigns, the past interest, the agreement and its installments (D74). */
export async function LegalCaseView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const deps = legalDeps(getDb());
  const detail = await getLegalCase(deps, actor, id).catch(notFoundAsNull);
  if (!detail) return <CaseNotFound />;
  const memorial = await memorialPhotoOf(memorialPhotoDeps(getDb()), actor, detail.id);
  const open = detail.status !== "settled";
  const canAgree =
    (detail.status === "in_progress" || detail.status === "defaulted") &&
    detail.pendingPastInterest.length === 0;
  const start = canAgree ? await agreementStart(deps, actor, detail.id) : null;
  const campaignOptions =
    open && detail.status !== "agreement" ? await editableCampaigns(deps, actor, detail) : null;

  return (
    <div className="flex flex-col gap-6">
      <article className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={customerPath(detail.customer.id)}
                className="text-lg font-semibold hover:text-primary"
              >
                {detail.customer.name}
              </Link>
              <CaseStatusBadge status={detail.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {formatCustomerCode(detail.customer.code)}
              {detail.customer.technicianName && ` · Técnico: ${detail.customer.technicianName}`} ·{" "}
              <Link href={customerStatementPath(detail.customer.id)} className="hover:text-primary">
                Estado de cuenta
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {open && (
              <EditCaseButton
                caseId={detail.id}
                details={detail}
                campaignIds={detail.campaigns.map((campaign) => campaign.id)}
                campaignOptions={campaignOptions}
              />
            )}
            {open && !Money.parse(detail.totalUsd).isPositive() && <CloseCaseButton caseId={detail.id} />}
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-4 px-5 py-4 text-sm sm:grid-cols-4">
          <Item label="Pasó a legal">
            <span className="tabular-nums">{formatDate(detail.openedOn)}</span>
          </Item>
          <Item label="N.º de expediente">{detail.fileNumber}</Item>
          <Item label="Memorial">{detail.filedOn && formatDate(detail.filedOn)}</Item>
          <Item label="Abogado">{detail.lawyer}</Item>
          {detail.notes && (
            <Item label="Notas" className="sm:col-span-4">
              <span className="font-normal whitespace-pre-line">{detail.notes}</span>
            </Item>
          )}
          {detail.closedOn && (
            <Item label="Cerrado" className="sm:col-span-4">
              <span className="font-normal">
                {formatDate(detail.closedOn)}
                {detail.closeReason && ` · ${detail.closeReason}`}
              </span>
            </Item>
          )}
        </dl>
      </article>

      <Section id="case-campaigns" title="Lo que debe">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campaña</TableHead>
              <TableHead>Venció</TableHead>
              <TableHead className="text-right">Capital (US$)</TableHead>
              <TableHead className="text-right">Interés (US$)</TableHead>
              <TableHead className="text-right">Total (US$)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {detail.campaigns.map((campaign) => (
              <TableRow key={campaign.id}>
                <TableCell className="font-medium">{campaignLabel(campaign)}</TableCell>
                <TableCell className="text-muted-foreground tabular-nums">
                  {formatDate(campaign.dueOn)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(campaign.capitalUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(campaign.interestUsd)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatMoney(campaign.totalUsd)}
                </TableCell>
              </TableRow>
            ))}
            {detail.campaigns.length > 1 && (
              <TableRow className="font-semibold">
                <TableCell colSpan={2}>Total</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(detail.capitalUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(detail.interestUsd)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(detail.totalUsd)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Section>

      {(detail.pendingPastInterest.length > 0 || detail.pastInterest.length > 0) && (
        <Section id="case-past-interest" title="Interés de los meses pasados">
          <div className="flex flex-col gap-5">
            {detail.pastInterest.length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {detail.pastInterest.map((row) => (
                  <li
                    key={row.chargeId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <span>
                      <span className="font-medium">{campaignLabel(row)}</span>{" "}
                      <span className="text-muted-foreground">
                        ·{" "}
                        {row.months === 1
                          ? monthName(row.fromMonth)
                          : `${monthName(row.fromMonth)} a ${monthName(row.toMonth)}`}{" "}
                        ({row.months} {row.months === 1 ? "mes" : "meses"})
                      </span>
                    </span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {row.chargedUsd !== row.computedUsd && (
                        <span className="text-xs text-muted-foreground line-through">
                          {formatUsd(row.computedUsd)}
                        </span>
                      )}
                      <span className="font-medium">{formatUsd(row.chargedUsd)}</span>
                      {row.chargeVoided && <Badge variant="destructive">Cargo anulado</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {detail.pendingPastInterest.length > 0 && (
              <PastInterestForm
                caseId={detail.id}
                previews={detail.pendingPastInterest}
                ratePercent={detail.ratePercent}
              />
            )}
          </div>
        </Section>
      )}

      {detail.agreement?.status === "active" ? (
        <Section
          id="case-agreement"
          title="Acuerdo de pago"
          actions={
            <>
              <PdfActions
                href={paymentPlanPdfPath(detail.id)}
                fileName={`plan-de-pagos-${detail.customer.code}.pdf`}
              />
              {detail.status === "agreement" && <CancelAgreementButton caseId={detail.id} />}
            </>
          }
        >
          <div className="flex flex-col gap-5">
            <AgreementFigures agreement={detail.agreement} />
            <InstallmentsTable agreement={detail.agreement} />
          </div>
        </Section>
      ) : (
        open && (
          <Section id="case-agreement" title="Acuerdo de pago">
            {start ? (
              <AgreementForm caseId={detail.id} start={start} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Primero cobra o condona el interés de los meses pasados; el acuerdo parte de lo que debe
                después.
              </p>
            )}
          </Section>
        )
      )}

      {[detail.agreement, ...detail.earlierAgreements]
        .filter((agreement): agreement is AgreementView => agreement?.status === "cancelled")
        .map((agreement) => (
          <Section key={agreement.id} id={`agreement-${agreement.id}`} title="Acuerdo anulado">
            <div className="flex flex-col gap-5">
              <AgreementFigures agreement={agreement} />
              <InstallmentsTable agreement={agreement} />
            </div>
          </Section>
        ))}

      <DocumentPhoto
        id="case-memorial"
        title="Memorial o sentencia"
        photo={memorial}
        src={memorial ? memorialPhotoPath(detail.id, memorial.id) : ""}
        empty="Sube la foto del memorial, la sentencia o el acuerdo firmado."
        actions={
          <PhotoButtons
            hasPhoto={memorial !== null}
            upload={attachMemorialPhotoAction.bind(null, detail.id)}
            remove={removeMemorialPhotoAction.bind(null, detail.id)}
          />
        }
      />
    </div>
  );
}

/** The case's campaigns plus the others the customer owes in, for the details dialog. */
async function editableCampaigns(
  deps: ReturnType<typeof legalDeps>,
  actor: Awaited<ReturnType<typeof requireActor>>,
  detail: LegalCaseDetail,
) {
  const owed = await owedCampaigns(deps, actor, detail.customer.id);
  const own = new Set(detail.campaigns.map((campaign) => campaign.id));
  return [
    ...detail.campaigns,
    ...owed.campaigns.filter((campaign) => !own.has(campaign.id) && !campaign.inCase),
  ];
}

function CaseNotFound() {
  return (
    <EmptyState icon={<GavelIcon />} title="No encontramos ese caso">
      <Link href={LEGAL_CASES_PATH} className="text-primary hover:underline">
        Volver a cobranza legal
      </Link>
    </EmptyState>
  );
}

export function LegalCaseSkeleton() {
  return (
    <Loading label="Cargando caso" className="gap-6">
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-44 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </Loading>
  );
}
