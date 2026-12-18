import { ChevronRightIcon, ReceiptIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PhotoButtons } from "@/modules/files/presentation/photo-buttons";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { can } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { ConfirmButton } from "@/shared/presentation/confirm-button";
import { EmptyState } from "@/shared/presentation/empty-state";
import { fileSlug, formatDate, formatDateTime, formatMoney, formatMonth } from "@/shared/presentation/format";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
import { PdfActions } from "@/shared/presentation/pdf-actions";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import {
  CardListSkeleton,
  FieldsSkeleton,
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
import {
  getExpenseReport,
  listExpenseReports,
  type ExpenseReportView,
} from "../application/expense-report-use-cases";
import { managesTravel } from "../application/report-access";
import type { ExpenseReportListItem, TravelExpense } from "../application/travel-ports";
import { expenseVehicleOptions } from "../application/vehicle-use-cases";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_REPORT_STATUSES,
  weekOf,
  type ExpenseReportStatus,
} from "../domain/expense-report";
import { drizzleTravelLookups } from "../infrastructure/drizzle-travel-lookups";
import { DeleteReportButton } from "./delete-report-button";
import {
  ExpenseForm,
  ExpenseReportHeaderForm,
  ReturnReportButton,
  StartExpenseReportForm,
} from "./expense-report-forms";
import {
  approveExpenseReportAction,
  attachExpenseReceiptAction,
  payExpenseReportAction,
  removeExpenseAction,
  removeExpenseReceiptAction,
  submitExpenseReportAction,
} from "./travel-actions";
import { expenseReportDeps, vehicleDeps } from "./travel-deps";
import { CATEGORY_LABELS, REPORT_STATUS_LOOK, weekdayName, weekLabel } from "./travel-labels";
import {
  EXPENSE_REPORTS_PATH,
  expensePath,
  expenseReceiptPath,
  expenseReportPath,
  expenseReportPdfPath,
} from "./travel-routes";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const bs = (value: string) => `Bs ${formatMoney(value)}`;

const reportWeek = (weekStart: string) => weekLabel(weekStart, weekOf(weekStart).saturday);

function StatusBadge({ status }: { status: ExpenseReportStatus }) {
  const look = REPORT_STATUS_LOOK[status];
  return <Badge variant={look.variant}>{look.label}</Badge>;
}

/** "Se le reembolsa Bs 120,00", "Devuelve Bs 80,00" or "Sin saldo": what the report settles. */
function balanceText(balance: string): string {
  const amount = Money.parse(balance, "BOB");
  if (amount.isZero()) return "Sin saldo";
  return amount.isPositive()
    ? `Reembolsar ${bs(balance)}`
    : `Devuelve ${bs(amount.negate().toDecimalString())}`;
}

/** What marking it paid settles, told to whoever pays it: who gives the balance to whom. */
function settlementText(balance: string): string {
  const amount = Money.parse(balance, "BOB");
  if (amount.isZero()) return "No queda saldo";
  return amount.isPositive()
    ? `Se reembolsan ${bs(balance)} al técnico`
    : `El técnico devuelve ${bs(amount.negate().toDecimalString())}`;
}

const listBalance = (report: ExpenseReportListItem) =>
  balanceText(
    Money.parse(report.subtotal, "BOB").subtract(Money.parse(report.cashAdvance, "BOB")).toDecimalString(),
  );

export async function ExpenseReportsTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const manages = managesTravel(actor);
  const status = first(params.status) ?? "";
  const technician = manages ? (first(params.technician) ?? "") : "";
  const [reports, technicians] = await Promise.all([
    listExpenseReports(expenseReportDeps(getDb()), actor, { status, technician }),
    manages ? drizzleTravelLookups(getDb()).technicians() : Promise.resolve([]),
  ]);
  const filtered = status !== "" || technician !== "";

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={EXPENSE_REPORTS_PATH} className="flex flex-wrap items-center gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Estado">
          <NativeSelectOption value="">Todos los estados</NativeSelectOption>
          {EXPENSE_REPORT_STATUSES.map((option) => (
            <NativeSelectOption key={option} value={option}>
              {REPORT_STATUS_LOOK[option].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {manages && (
          <NativeSelect name="technician" defaultValue={technician} aria-label="Técnico">
            <NativeSelectOption value="">Todos los técnicos</NativeSelectOption>
            {technicians.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </LiveFilterForm>
      {reports.length === 0 ? (
        <EmptyState icon={<ReceiptIcon />} title={filtered ? "Sin resultados" : "Todavía no hay informes"}>
          {filtered
            ? "Prueba con otro estado o técnico."
            : "Cada semana, el técnico anota aquí sus gastos con la foto de cada factura."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Semana</TableHead>
                  {manages && <TableHead>Técnico</TableHead>}
                  <TableHead className="text-right">Gastos</TableHead>
                  <TableHead className="text-right">Viáticos</TableHead>
                  <TableHead className="text-right">Adelantado</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Abrir</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reports.map((report) => (
                  <TableRow key={report.id} className="group relative">
                    <TableCell>
                      <Link
                        href={expenseReportPath(report.id)}
                        className="font-medium group-hover:text-primary after:absolute after:inset-0"
                      >
                        {reportWeek(report.weekStart)}
                      </Link>
                    </TableCell>
                    {manages && <TableCell>{report.technician.name}</TableCell>}
                    <TableCell className="text-right tabular-nums">{report.expenseCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(report.subtotal)}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {formatMoney(report.cashAdvance)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{listBalance(report)}</TableCell>
                    <TableCell>
                      <StatusBadge status={report.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <ChevronRightIcon
                        className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </WideOnly>
          <CardList label="Informes de viáticos">
            {reports.map((report) => (
              <CardListItem key={report.id} className="relative gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={expenseReportPath(report.id)}
                    className="min-w-0 truncate font-medium after:absolute after:inset-0"
                  >
                    {reportWeek(report.weekStart)}
                  </Link>
                  <StatusBadge status={report.status} />
                </div>
                {manages && <CardField label="Técnico">{report.technician.name}</CardField>}
                <CardField label="Viáticos">{bs(report.subtotal)}</CardField>
                <CardField label="Saldo">{listBalance(report)}</CardField>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

export function ExpenseReportsTableSkeleton() {
  return (
    <Loading label="Cargando informes">
      <FiltersSkeleton search={false} selects={2} />
      <TableSkeleton
        columns={[
          { shape: "text" },
          { shape: "text" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton lines={2} />
    </Loading>
  );
}

export async function NewExpenseReport() {
  // The session first: the date belongs to the request, not to a prerendered page.
  await requireActor();
  return <StartExpenseReportForm today={todayInBolivia()} />;
}

/** The new report's form while it loads, laid out like `StartExpenseReportForm`. */
export function NewExpenseReportSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <div
        aria-hidden
        className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
      >
        <div className="flex flex-col gap-4 p-5">
          <FieldsSkeleton rows={[2, 1]} />
        </div>
        <div className="flex gap-3 bg-muted/30 px-5 py-4">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </Loading>
  );
}

async function loadReport(
  actor: Awaited<ReturnType<typeof requireActor>>,
  id: string,
): Promise<ExpenseReportView> {
  return getExpenseReport(expenseReportDeps(getDb()), actor, id).catch((error: unknown) => {
    if (
      isDomainError(error) &&
      (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED" || error.code === "FORBIDDEN")
    )
      notFound();
    throw error;
  });
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  );
}

/** Who sent, approved and paid it, and when; a returned draft says why. */
function Trail({ report }: { report: ExpenseReportView }) {
  const lines = [
    report.submitted &&
      `Enviado por ${report.submitted.byName ?? "—"} el ${formatDateTime(report.submitted.at)}.`,
    report.approved &&
      `Aprobado por ${report.approved.byName ?? "—"} el ${formatDateTime(report.approved.at)}.`,
    report.paid && `Pagado por ${report.paid.byName ?? "—"} el ${formatDateTime(report.paid.at)}.`,
  ].filter(Boolean);
  return (
    <>
      {report.status === "draft" && report.returnReason && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm">
          <span className="font-medium">Devuelto para corregir:</span> {report.returnReason}
        </p>
      )}
      {report.status !== "draft" && lines.length > 0 && (
        <p className="text-sm text-muted-foreground">{lines.join(" ")}</p>
      )}
      {report.observations && <p className="text-sm text-muted-foreground">Obs.: {report.observations}</p>}
    </>
  );
}

function ExpenseItem({ report, expense }: { report: ExpenseReportView; expense: TravelExpense }) {
  // The section already names the category, so the date leads (the paper form's sections).
  const details = [
    expense.vehicle?.name,
    expense.odometer !== null && `${expense.odometer.toLocaleString("es-BO")} km`,
    expense.controlCode && `N° ${expense.controlCode}`,
  ].filter(Boolean);
  const receipt = expense.receiptId ? expenseReceiptPath(expense.id, expense.receiptId) : null;
  return (
    <li className="flex gap-3 p-4">
      {receipt ? (
        <a
          href={receipt}
          target="_blank"
          rel="noopener"
          className="relative size-16 shrink-0 overflow-hidden rounded-md border bg-muted"
        >
          {/* Not optimized: the photo is behind the session, and it is already reduced (D67). */}
          <Image src={receipt} alt="Factura" fill unoptimized sizes="4rem" className="object-cover" />
        </a>
      ) : (
        <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground">
          <ReceiptIcon className="size-5" aria-label="Sin foto" />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium tabular-nums">
              {expense.category === "food" && `${weekdayName(expense.expenseDate)} `}
              {formatDate(expense.expenseDate)}
            </p>
            {details.length > 0 && (
              <p className="text-xs text-muted-foreground tabular-nums">{details.join(" · ")}</p>
            )}
            {expense.description && <p className="text-sm">{expense.description}</p>}
            {expense.corrected && (
              <p className="text-xs text-muted-foreground">
                Corregido por {expense.corrected.byName ?? "administración"} el{" "}
                {formatDateTime(expense.corrected.at)}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="font-medium tabular-nums">{bs(expense.amount)}</span>
            {expense.paidBy === "company" && <Badge variant="neutral">Pagó Agrosoil</Badge>}
          </div>
        </div>
        {report.allowed.edit && (
          <div className="flex flex-wrap items-center gap-2">
            <PhotoButtons
              hasPhoto={expense.receiptId !== null}
              upload={attachExpenseReceiptAction.bind(null, report.id, expense.id)}
              remove={removeExpenseReceiptAction.bind(null, report.id, expense.id)}
              removeLabel="Quitar foto"
            />
            <Link
              href={expensePath(report.id, expense.id)}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Editar
            </Link>
            <ConfirmButton
              label="Quitar"
              title="¿Quitar este gasto?"
              description="Se borra del informe junto con la foto de su factura."
              confirm="Quitar"
              variant="destructive"
              run={removeExpenseAction.bind(null, report.id, expense.id)}
            />
          </div>
        )}
      </div>
    </li>
  );
}

/** Everything in the section, whoever paid it, as the paper form's section total. */
function categoryTotal(expenses: readonly TravelExpense[]): string {
  return Money.sum(
    expenses.map((expense) => Money.parse(expense.amount, "BOB")),
    "BOB",
  ).toDecimalString();
}

function Summary({ report }: { report: ExpenseReportView }) {
  const categories = EXPENSE_CATEGORIES.filter(
    (category) => !Money.parse(report.categories[category], "BOB").isZero(),
  );
  const { totals } = report;
  const balance = Money.parse(totals.balance, "BOB");
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
      <h3 className="text-sm font-semibold">Resumen</h3>
      <dl className="flex flex-col gap-1.5 text-sm">
        {categories.map((category) => (
          <div key={category} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{CATEGORY_LABELS[category]}</dt>
            <dd className="tabular-nums">{formatMoney(report.categories[category])}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t pt-1.5 font-medium">
          <dt>Subtotal de viáticos</dt>
          <dd className="tabular-nums">{bs(totals.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Efectivo adelantado</dt>
          <dd className="tabular-nums">− {formatMoney(totals.cashAdvance)}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t pt-1.5 text-base font-semibold">
          <dt>{balance.isNegative() ? "Devuelve" : "A reembolsar"}</dt>
          <dd className="tabular-nums">
            {bs(balance.isNegative() ? balance.negate().toDecimalString() : totals.balance)}
          </dd>
        </div>
        {!Money.parse(totals.paidByCompany, "BOB").isZero() && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <dt>Pagado por Agrosoil (no se reembolsa)</dt>
            <dd className="tabular-nums">{formatMoney(totals.paidByCompany)}</dd>
          </div>
        )}
      </dl>
      {report.months.map((month) => {
        const over = Money.parse(month.remaining, "BOB").isNegative();
        return (
          <p
            key={month.month}
            className={over ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}
          >
            Límite de {formatMonth(month.month)}: {bs(month.limit)}. Lleva {bs(month.spent)}
            {report.status === "draft" ? ", con este informe" : ""}
            {over
              ? `; pasó el límite por ${bs(Money.parse(month.remaining, "BOB").negate().toDecimalString())}.`
              : `; quedan ${bs(month.remaining)}.`}
          </p>
        );
      })}
    </section>
  );
}

export async function ExpenseReportDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const report = await loadReport(actor, id);
  const week = weekOf(report.weekStart);
  const { allowed } = report;
  const vehicles = allowed.edit
    ? await expenseVehicleOptions(vehicleDeps(getDb()), actor, null, report.technician.id)
    : [];
  const today = todayInBolivia();
  const defaultDate = today >= week.start && today <= week.end ? today : week.start;
  const fileName = `viaticos-${fileSlug(report.technician.name)}-${report.weekStart}.pdf`;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">{reportWeek(report.weekStart)}</h2>
          <StatusBadge status={report.status} />
          <span className="ml-auto">
            <PdfActions href={expenseReportPdfPath(report.id)} fileName={fileName} />
          </span>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          <Fact label="Técnico">{report.technician.name}</Fact>
          <Fact label="Cargo">{report.position ?? "—"}</Fact>
          <Fact label="Zona de trabajo">{report.workZone ?? "—"}</Fact>
          <Fact label="Efectivo adelantado">{bs(report.cashAdvance)}</Fact>
        </dl>
        <Trail report={report} />
        {allowed.edit && (
          <div className="border-t pt-4">
            <ExpenseReportHeaderForm
              key={`${report.cashAdvance}|${report.observations ?? ""}`}
              reportId={report.id}
              cashAdvance={report.cashAdvance}
              observations={report.observations}
            />
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Gastos</h3>
        {allowed.edit && !allowed.submit && (
          <p className="text-sm text-muted-foreground">
            Puedes corregir, quitar o agregar gastos mientras el informe no esté pagado, sin devolverlo al
            técnico. Cada cambio queda en el registro de cambios con tu nombre.
          </p>
        )}
        {report.expenses.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card/60 px-5 py-6 text-center text-sm text-muted-foreground">
            {allowed.edit ? "Anota cada gasto con su factura; la foto se agrega en el gasto." : "Sin gastos."}
          </p>
        ) : (
          EXPENSE_CATEGORIES.map((category) => {
            const expenses = report.expenses.filter((expense) => expense.category === category);
            if (expenses.length === 0) return null;
            return (
              <section key={category} className="flex flex-col gap-2">
                <h4 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                  {CATEGORY_LABELS[category]}
                  <span className="font-medium tabular-nums">{bs(categoryTotal(expenses))}</span>
                </h4>
                <ul className="divide-y rounded-xl border bg-card shadow-xs">
                  {expenses.map((expense) => (
                    <ExpenseItem key={expense.id} report={report} expense={expense} />
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </section>

      {allowed.edit && (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">Agregar gasto</h3>
          <ExpenseForm reportId={report.id} defaultDate={defaultDate} vehicles={vehicles} />
        </section>
      )}

      <Summary report={report} />

      {(allowed.submit || allowed.approve || allowed.returnIt || allowed.pay) && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <p className="w-full text-sm text-muted-foreground sm:w-auto sm:flex-1">
            {allowed.submit &&
              "Cuando esté completo, envíalo: ya no se podrá cambiar salvo que te lo devuelvan."}
            {allowed.approve &&
              "Revisa los gastos y sus facturas; si algo no está bien, devuélvelo al técnico."}
            {allowed.pay &&
              `${settlementText(report.totals.balance)}; al marcarlo pagado, el informe queda cerrado.`}
          </p>
          {allowed.submit && <DeleteReportButton reportId={report.id} />}
          {allowed.returnIt && <ReturnReportButton reportId={report.id} />}
          {allowed.submit && (
            <ConfirmButton
              label="Enviar"
              variant="outline"
              title="¿Enviar el informe?"
              description="Pasa a gerencia para su aprobación y deja de poder cambiarse."
              confirm="Enviar"
              run={submitExpenseReportAction.bind(null, report.id)}
            />
          )}
          {allowed.approve && (
            <ConfirmButton
              label="Aprobar"
              variant="outline"
              title="¿Aprobar el informe?"
              description="Pasa a administración para que lo pague."
              confirm="Aprobar"
              run={approveExpenseReportAction.bind(null, report.id)}
            />
          )}
          {allowed.pay && (
            <ConfirmButton
              label="Marcar como pagado"
              variant="outline"
              title="¿Marcar como pagado?"
              description={`${settlementText(report.totals.balance)}. El informe queda cerrado.`}
              confirm="Marcar como pagado"
              run={payExpenseReportAction.bind(null, report.id)}
            />
          )}
        </section>
      )}
      {!allowed.submit &&
        can(actor, "travel.report") &&
        report.technician.id === actor.id &&
        report.status !== "paid" && (
          <p className="text-sm text-muted-foreground">
            {report.status === "submitted"
              ? "Esperando la aprobación de gerencia."
              : "Esperando el pago de administración."}
          </p>
        )}
    </div>
  );
}

export function ExpenseReportDetailSkeleton() {
  return (
    <Loading label="Cargando informe" className="max-w-4xl gap-6">
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-48 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </Loading>
  );
}

export async function EditExpense({ params }: { params: Promise<{ id: string; expenseId: string }> }) {
  const { id, expenseId } = await params;
  const actor = await requireActor();
  const report = await loadReport(actor, id);
  const expense = report.expenses.find((candidate) => candidate.id === expenseId);
  if (!expense || !report.allowed.edit) notFound();
  const vehicles = await expenseVehicleOptions(
    vehicleDeps(getDb()),
    actor,
    expense.vehicle?.id ?? null,
    report.technician.id,
  );
  return (
    <section className="flex max-w-4xl flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
      <p className="text-sm text-muted-foreground">{reportWeek(report.weekStart)}</p>
      <ExpenseForm
        reportId={report.id}
        expense={expense}
        defaultDate={expense.expenseDate}
        vehicles={vehicles}
      />
    </section>
  );
}

export function EditExpenseSkeleton() {
  return (
    <Loading label="Cargando gasto" className="max-w-4xl">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5" aria-hidden>
        <FieldsSkeleton rows={[3, 2]} />
      </div>
    </Loading>
  );
}
