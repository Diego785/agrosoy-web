import { GavelIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { newLegalPaymentPath, paymentPath } from "@/modules/collections/presentation/collection-routes";
import { formatCustomerCode } from "@/modules/customers/domain/customer";
import { customerPath } from "@/modules/customers/presentation/customer-routes";
import { DocumentPhoto } from "@/modules/files/presentation/document-photo";
import { PhotoButtons } from "@/modules/files/presentation/photo-buttons";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { customerStatementPath } from "@/modules/receivables/presentation/statement-routes";
import { can } from "@/shared/application/permissions";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatMoney, formatRate, formatUsd } from "@/shared/presentation/format";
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
import { buttonVariants } from "@/shared/presentation/ui/button";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import { agreementStart } from "../application/legal-agreements";
import type {
  AgreementView,
  CaseCampaignView,
  InstallmentView,
  LegalCaseDetail,
  LegalCaseSummary,
} from "../application/legal-ports";
import {
  accountOptions,
  caseCustomerOptions,
  getLegalCase,
  listLegalCases,
} from "../application/legal-use-cases";
import { memorialPhotoOf } from "../application/memorial-photo";
import { rateText } from "../domain/daily-interest";
import { AgreementForm } from "./agreement-form";
import { CancelAgreementButton, CloseCaseButton, RemoveCaseButton, VoidInterestButton } from "./case-buttons";
import { AddAccountsButton, EditCaseButton, OpenCaseForm } from "./case-forms";
import { FixInterestButton, InterestStartButton } from "./interest-forms";
import { InterestPeriods, daysText } from "./interest-periods";
import {
  attachMemorialPhotoAction,
  removeCampaignAction,
  removeMemorialPhotoAction,
  resumeInterestAction,
} from "./legal-actions";
import { legalDeps, memorialPhotoDeps } from "./legal-deps";
import {
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  CASE_STATUS_VARIANTS,
  INSTALLMENT_KIND_LABELS,
  INSTALLMENT_STATUS_LABELS,
  INSTALLMENT_STATUS_VARIANTS,
} from "./legal-labels";
import { LEGAL_CASES_PATH, legalCasePath, memorialPhotoPath, paymentPlanPdfPath } from "./legal-routes";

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
          title={status === "open" ? "No hay clientes en cobranza legal" : "Sin resultados"}
        >
          {status === "open"
            ? "Registra a un cliente cuando pase al departamento legal."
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
                  <TableHead className="text-right">Capital (US$)</TableHead>
                  <TableHead className="text-right">Interés (US$)</TableHead>
                  <TableHead className="text-right">Debe (US$)</TableHead>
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
                        {summary.stage && ` · ${CASE_STAGE_LABELS[summary.stage]}`}
                        {summary.fileNumber && ` · Exp. ${summary.fileNumber}`}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{campaignsText(summary)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(summary.capitalUsd)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(summary.interestUsd)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(summary.totalUsd)}
                      <span className="block text-xs font-normal text-muted-foreground">
                        Bs {formatMoney(summary.totalBob)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <CaseStatusBadge status={summary.status} />
                      {summary.status === "agreement" && (
                        <div className="mt-1">
                          <InstallmentsCell summary={summary} />
                        </div>
                      )}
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
                <CardField label="Capital">{formatUsd(summary.capitalUsd)}</CardField>
                <CardField label="Interés">{formatUsd(summary.interestUsd)}</CardField>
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
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "badge" },
        ]}
      />
      <CardListSkeleton lines={5} />
    </Loading>
  );
}

/** The form to register a customer; choosing one reloads it with what they owe. */
export async function NewLegalCase({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const deps = legalDeps(getDb());
  const customers = await caseCustomerOptions(deps, actor);
  const chosen = customers.find((customer) => customer.id === first(params.customer));
  return (
    <OpenCaseForm
      key={chosen?.id ?? ""}
      customers={customers}
      options={chosen ? await accountOptions(deps, actor, chosen.id) : null}
      today={todayInBolivia()}
      canSetTerms={can(actor, "legal.manage")}
      canCreateCustomers={can(actor, "customers.manage")}
      canCreateCampaigns={can(actor, "catalog.manage")}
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
          <span className="tabular-nums">{formatDate(agreement.interestThrough)}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            después corre otra vez por día si todavía debe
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
          <span>Interés del acuerdo</span>
          <span className="tabular-nums">{formatUsd(agreement.projectedUsd)}</span>
        </div>
        <InterestPeriods
          periods={agreement.periods.map((period) => ({ ...period, usdAmount: period.computedUsd }))}
        />
        {agreement.interestReason && (
          <p className="border-t pt-1 text-xs">
            Se acordó {formatUsd(agreement.interestUsd)}: {agreement.interestReason}
          </p>
        )}
        {givenBack.isPositive() && (
          <p className="border-t pt-1 text-xs">
            Al anularlo se quitó {formatUsd(givenBack.toDecimalString())} del interés de los días que todavía
            no habían pasado.
          </p>
        )}
      </div>
    </div>
  );
}

/** The case's totals to today, and what legal collection has recovered (D74). */
function CaseFigures({ detail }: { detail: LegalCaseDetail }) {
  // An agreement charges its interest whole, days still to come included.
  const agreed = detail.status === "agreement";
  const figures = [
    { label: "Capital", value: detail.capitalUsd },
    { label: agreed ? "Interés del acuerdo" : "Interés a hoy", value: detail.interestUsd },
    {
      label: agreed ? "Debe" : "Debe hoy",
      value: detail.totalUsd,
      note: `Bs ${formatMoney(detail.totalBob)}`,
      strong: true,
    },
    {
      label: "Cobrado en legal",
      value: detail.collected.totalUsd,
      note: `Capital ${formatMoney(detail.collected.capitalUsd)} · Interés ${formatMoney(detail.collected.interestUsd)}`,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {figures.map((figure) => (
        <div key={figure.label} className="rounded-xl border bg-card px-4 py-3 shadow-xs">
          <dt className="text-xs text-muted-foreground">{figure.label}</dt>
          <dd className={figure.strong ? "text-lg font-semibold tabular-nums" : "text-lg tabular-nums"}>
            {formatUsd(figure.value)}
          </dd>
          {figure.note && <dd className="text-xs text-muted-foreground tabular-nums">{figure.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** One campaign of the case: its capital, the interest charged and the one that runs by the day. */
function CampaignDebt({
  detail,
  campaign,
  canManage,
  today,
}: {
  detail: LegalCaseDetail;
  campaign: CaseCampaignView;
  canManage: boolean;
  today: string;
}) {
  const uncharged = campaign.chargedThrough === campaign.interestFrom;
  const days = campaign.running.reduce((total, period) => total + period.days, 0);
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-medium">{campaignLabel(campaign)}</span>
          <span className="block text-xs text-muted-foreground">
            Venció el {formatDate(campaign.dueOn)} · interés desde el {formatDate(campaign.interestFrom)}
            {campaign.interestUntil && ` · cerrado al ${formatDate(campaign.interestUntil)}`}
          </span>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {uncharged && detail.campaigns.length > 1 && (
              <ConfirmButton
                label="Quitar"
                title={`¿Sacar ${campaignLabel(campaign)} de cobranza legal?`}
                description="La deuda vuelve al técnico como estaba."
                confirm="Quitar"
                run={removeCampaignAction.bind(null, detail.id, campaign.id)}
              />
            )}
            {uncharged && <InterestStartButton caseId={detail.id} campaign={campaign} />}
            {campaign.interestUntil ? (
              <ConfirmButton
                label="Reanudar interés"
                title="¿Reanudar el interés?"
                description={`Vuelve a correr por día desde el ${formatDate(campaign.interestUntil)}.`}
                confirm="Reanudar"
                variant="outline"
                run={resumeInterestAction.bind(null, detail.id, campaign.id)}
              />
            ) : (
              detail.agreement?.status !== "active" && (
                <FixInterestButton caseId={detail.id} campaign={campaign} today={today} />
              )
            )}
          </div>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <Item label="Capital">
          <span className="tabular-nums">{formatUsd(campaign.capitalUsd)}</span>
        </Item>
        <Item label="Interés cargado">
          <span className="tabular-nums">{formatUsd(campaign.chargedInterestUsd)}</span>
        </Item>
        <Item label={days > 0 ? `Interés corriendo (${daysText(days)})` : "Interés corriendo"}>
          <span className="tabular-nums">{formatUsd(campaign.runningInterestUsd)}</span>
        </Item>
        <Item label="Total">
          <span className="tabular-nums">{formatUsd(campaign.totalUsd)}</span>
        </Item>
      </dl>
      <InterestPeriods periods={campaign.running} />
    </li>
  );
}

/** Interest that already became a charge, the last of each campaign with a way back. */
function InterestCharges({ detail, canManage }: { detail: LegalCaseDetail; canManage: boolean }) {
  return (
    <ul className="divide-y text-sm">
      {detail.interestCharges.map((charge) => (
        <li
          key={charge.id}
          className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
        >
          <span>
            <span className="font-medium">{campaignLabel(charge.campaign)}</span>{" "}
            <span className="text-muted-foreground">
              · {formatDate(charge.from)} al {formatDate(charge.through)} ({daysText(charge.days)})
            </span>
          </span>
          <span className="flex items-center gap-2 tabular-nums">
            {charge.chargedUsd !== charge.computedUsd && (
              <span className="text-xs text-muted-foreground line-through">
                {formatUsd(charge.computedUsd)}
              </span>
            )}
            <span className="font-medium">{formatUsd(charge.chargedUsd)}</span>
            {charge.isVoided && <Badge variant="destructive">Deshecho</Badge>}
            {canManage && charge.canVoid && <VoidInterestButton caseId={detail.id} interestId={charge.id} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What came in since the case opened, each payment split between capital and interest. */
function CasePayments({ detail, linkReceipts }: { detail: LegalCaseDetail; linkReceipts: boolean }) {
  const receipt = (payment: LegalCaseDetail["payments"][number]) => {
    const text = payment.receiptNumber === null ? "Pago" : `Recibo N.º ${payment.receiptNumber}`;
    return linkReceipts && payment.paymentId ? (
      <Link href={paymentPath(payment.paymentId)} className="font-medium hover:text-primary">
        {text}
      </Link>
    ) : (
      <span className="font-medium">{text}</span>
    );
  };
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Fecha</TableHead>
          <TableHead>Recibo</TableHead>
          <TableHead>Campaña</TableHead>
          <TableHead className="text-right">Capital (US$)</TableHead>
          <TableHead className="text-right">Interés (US$)</TableHead>
          <TableHead className="text-right">Total (US$)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {detail.payments.map((payment, index) => (
          <TableRow key={index}>
            <TableCell className="tabular-nums">{formatDate(payment.date)}</TableCell>
            <TableCell>{receipt(payment)}</TableCell>
            <TableCell className="text-muted-foreground">{campaignLabel(payment.campaign)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatMoney(payment.capitalUsd)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatMoney(payment.interestUsd)}</TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(payment.totalUsd)}
            </TableCell>
          </TableRow>
        ))}
        {detail.payments.length > 1 && (
          <TableRow className="font-semibold">
            <TableCell colSpan={3}>Total cobrado</TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(detail.collected.capitalUsd)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(detail.collected.interestUsd)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(detail.collected.totalUsd)}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

/** A legal case: what is owed to the day, the interest charged, the payments and the agreement (D74). */
export async function LegalCaseView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const deps = legalDeps(getDb());
  const detail = await getLegalCase(deps, actor, id).catch(notFoundAsNull);
  if (!detail) return <CaseNotFound />;
  const today = todayInBolivia();
  const open = detail.status !== "settled";
  const canRegister = open && can(actor, "legal.register");
  const canManage = open && can(actor, "legal.manage");
  const owes = Money.parse(detail.totalUsd).isPositive();
  const memorial = await memorialPhotoOf(memorialPhotoDeps(getDb()), actor, detail.id);
  const start =
    canManage && detail.status !== "agreement" && Money.parse(detail.capitalUsd).isPositive()
      ? await agreementStart(deps, actor, detail.id)
      : null;
  const accounts =
    canRegister && detail.status !== "agreement"
      ? await accountOptions(deps, actor, detail.customer.id)
      : null;

  return (
    <div className="flex flex-col gap-6">
      <article className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {can(actor, "customers.view") ? (
                <Link
                  href={customerPath(detail.customer.id)}
                  className="text-lg font-semibold hover:text-primary"
                >
                  {detail.customer.name}
                </Link>
              ) : (
                <span className="text-lg font-semibold">{detail.customer.name}</span>
              )}
              <CaseStatusBadge status={detail.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {formatCustomerCode(detail.customer.code)}
              {detail.customer.technicianName && ` · Técnico: ${detail.customer.technicianName}`}
              {can(actor, "statements.view") && (
                <>
                  {" "}
                  ·{" "}
                  <Link href={customerStatementPath(detail.customer.id)} className="hover:text-primary">
                    Estado de cuenta
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canRegister && (
              <EditCaseButton
                caseId={detail.id}
                details={detail}
                terms={
                  canManage ? { ratePercent: detail.ratePercent, exchangeRate: detail.exchangeRate } : null
                }
              />
            )}
            {canManage && detail.canRemove && <RemoveCaseButton caseId={detail.id} />}
            {canManage && !owes && <CloseCaseButton caseId={detail.id} />}
            {open && owes && can(actor, "payments.manage") && (
              <Link href={newLegalPaymentPath(detail.customer.id)} className={buttonVariants({ size: "sm" })}>
                Registrar pago
              </Link>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 text-sm sm:grid-cols-4">
          <Item label="Pasó a legal">
            <span className="tabular-nums">{formatDate(detail.openedOn)}</span>
          </Item>
          <Item label="En qué está">{detail.stage && CASE_STAGE_LABELS[detail.stage]}</Item>
          <Item label="Interés">{rateText(detail.ratePercent)} % mensual, por día</Item>
          <Item label="Tipo de cambio">
            <span className="tabular-nums">Bs {formatRate(detail.exchangeRate)}</span>
          </Item>
          <Item label="Abogado">{detail.lawyer}</Item>
          <Item label="N.º de expediente">{detail.fileNumber}</Item>
          <Item label="Memorial">{detail.filedOn && formatDate(detail.filedOn)}</Item>
          {detail.notes && (
            <Item label="Notas" className="col-span-full">
              <span className="font-normal whitespace-pre-line">{detail.notes}</span>
            </Item>
          )}
          {detail.closedOn && (
            <Item label="Cerrado" className="col-span-full">
              <span className="font-normal">
                {formatDate(detail.closedOn)}
                {detail.closeReason && ` · ${detail.closeReason}`}
              </span>
            </Item>
          )}
        </dl>
      </article>

      <CaseFigures detail={detail} />

      <Section
        id="case-campaigns"
        title="Lo que debe"
        actions={
          accounts &&
          (accounts.otherCampaigns.length > 0 || accounts.campaigns.some((campaign) => !campaign.inCase)) && (
            <AddAccountsButton caseId={detail.id} options={accounts} />
          )
        }
      >
        <ul className="divide-y">
          {detail.campaigns.map((campaign) => (
            <CampaignDebt
              key={campaign.id}
              detail={detail}
              campaign={campaign}
              canManage={canManage}
              today={today}
            />
          ))}
        </ul>
      </Section>

      {detail.payments.length > 0 && (
        <Section id="case-payments" title="Pagos">
          <CasePayments detail={detail} linkReceipts={can(actor, "payments.manage")} />
        </Section>
      )}

      {detail.interestCharges.length > 0 && (
        <Section id="case-interest" title="Interés cargado">
          <InterestCharges detail={detail} canManage={canManage} />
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
              {canManage && detail.status === "agreement" && <CancelAgreementButton caseId={detail.id} />}
            </>
          }
        >
          <div className="flex flex-col gap-5">
            <AgreementFigures agreement={detail.agreement} />
            <InstallmentsTable agreement={detail.agreement} />
          </div>
        </Section>
      ) : (
        start && (
          <Section id="case-agreement" title="Acuerdo de pago">
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">
                Registrar un acuerdo con cuotas
              </summary>
              <div className="pt-5">
                <AgreementForm caseId={detail.id} start={start} />
              </div>
            </details>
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
          can(actor, "legal.register") && (
            <PhotoButtons
              hasPhoto={memorial !== null}
              upload={attachMemorialPhotoAction.bind(null, detail.id)}
              remove={removeMemorialPhotoAction.bind(null, detail.id)}
            />
          )
        }
      />
    </div>
  );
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
