import { ArrowRightIcon, ChartColumnIcon, ShieldAlertIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { PageHeader } from "@/shared/presentation/app-shell";
import { DateFilter } from "@/shared/presentation/date-filter";
import { EmptyState } from "@/shared/presentation/empty-state";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import {
  CardListSkeleton,
  FiltersSkeleton,
  Loading,
  Skeleton,
  TableSkeleton,
} from "@/shared/presentation/skeletons";
import { NativeSelect, NativeSelectOption } from "@/shared/presentation/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import type { ReportFilter } from "../application/report-filter";
import { PERIODS } from "../domain/period";
import {
  canSeeReport,
  findReport,
  REPORT_AREAS,
  REPORTS,
  type ReportArea,
  type ReportEntry,
} from "./report-catalog";
import { ReportExports } from "./report-exports";
import { REPORTS_PATH, reportPath } from "./report-routes";
import { filterInput, runReport } from "./report-run";
import type { ReportOption, ReportOptions } from "./report-scope";
import { PERIOD_LABELS } from "./report-columns";
import { formatReportValue, isEmptyReport, isNumeric, type ReportSection } from "./report-table";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The reports this user may open, by area, with what each one shows. */
export async function ReportIndex() {
  const actor = await requireActor();
  const visible = REPORTS.filter((report) => canSeeReport(actor, report));
  if (visible.length === 0) {
    return (
      <EmptyState icon={<ChartColumnIcon />} title="Sin reportes disponibles">
        Tu usuario no tiene acceso a ningún reporte.
      </EmptyState>
    );
  }
  const byArea = Map.groupBy(visible, (report) => report.area);
  return (
    <div className="flex flex-col gap-6">
      {(Object.keys(REPORT_AREAS) as ReportArea[])
        .filter((area) => byArea.has(area))
        .map((area) => (
          <section key={area} aria-labelledby={`area-${area}`} className="flex flex-col gap-3">
            <h2 id={`area-${area}`} className="text-sm font-semibold text-muted-foreground">
              {REPORT_AREAS[area]}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(byArea.get(area) ?? []).map((report) => (
                <Link
                  key={report.slug}
                  href={reportPath(report.slug)}
                  className="group flex items-center gap-4 rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary font-semibold text-secondary-foreground tabular-nums">
                    {report.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{report.title}</span>
                    <span className="block text-sm text-muted-foreground">{report.summary}</span>
                  </span>
                  <ArrowRightIcon
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </Link>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

export function ReportIndexSkeleton() {
  return (
    <Loading label="Cargando reportes">
      <Skeleton className="h-4 w-36" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-20 rounded-xl" />
        ))}
      </div>
    </Loading>
  );
}

/** A report's title for its page header, or a 404 for a report that doesn't exist. */
export function reportOrNotFound(slug: string): ReportEntry {
  const report = findReport(slug);
  if (!report) notFound();
  return report;
}

/** A report with its filters and tables; the header's buttons export the same (D62). */
export async function ReportView({ slug, searchParams }: { slug: string; searchParams: SearchParams }) {
  const report = reportOrNotFound(slug);
  const actor = await requireActor();
  if (!canSeeReport(actor, report)) {
    return (
      <EmptyState icon={<ShieldAlertIcon />} title="Sin acceso">
        Tu usuario no tiene acceso a este reporte.
      </EmptyState>
    );
  }
  const { result, filter, options, ownFigures } = await runReport(
    report,
    actor,
    filterInput(await searchParams),
  );

  return (
    <div className="flex flex-col gap-6">
      <ReportFilters report={report} filter={filter} options={options} ownFigures={ownFigures} />
      <p className="text-sm text-muted-foreground">{result.scope.join(" · ")}</p>
      {isEmptyReport(result) ? (
        <EmptyReport report={report} filter={filter} />
      ) : (
        result.sections.map((section, index) => <ReportSectionView key={index} section={section} />)
      )}
    </div>
  );
}

function EmptyReport({ report, filter }: { report: ReportEntry; filter: ReportFilter }) {
  const empty = report.empty?.(filter) ?? {
    title: "Sin datos con estos filtros",
    hint:
      report.area === "sales"
        ? "Prueba con otra campaña, técnico o período."
        : "Prueba con otro almacén, producto o período.",
  };
  return (
    <EmptyState icon={<ChartColumnIcon />} title={empty.title}>
      {empty.hint}
    </EmptyState>
  );
}

export function ReportViewSkeleton() {
  return (
    <Loading label="Cargando reporte" className="gap-6">
      <FiltersSkeleton search={false} selects={2} />
      <Skeleton className="my-0.5 h-4 w-72" />
      <TableSkeleton
        columns={[
          { shape: "text" },
          { shape: "text" },
          ...Array.from({ length: 6 }, () => ({ shape: "short" as const, align: "right" as const })),
        ]}
      />
      <CardListSkeleton />
    </Loading>
  );
}

function ReportFilters({
  report,
  filter,
  options,
  ownFigures,
}: {
  report: ReportEntry;
  filter: ReportFilter;
  options: ReportOptions;
  ownFigures: boolean;
}) {
  const has = (key: keyof ReportFilter) => report.filters.includes(key);
  const choose = (
    key: "warehouse" | "supplier" | "zone" | "customer" | "product",
    label: string,
    all: string,
    list: ReportOption[],
  ) =>
    has(key) && (
      <NativeSelect name={key} defaultValue={filter[key] ?? ""} aria-label={label}>
        <NativeSelectOption value="">{all}</NativeSelectOption>
        {list.map((option) => (
          <NativeSelectOption key={option.id} value={option.id}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  return (
    <LiveFilterForm
      action={reportPath(report.slug)}
      className="flex flex-wrap items-center gap-2 print:hidden"
    >
      {has("period") && (
        <NativeSelect name="period" defaultValue={filter.period ?? "month"} aria-label="Período">
          {PERIODS.map((period) => (
            <NativeSelectOption key={period} value={period}>
              {PERIOD_LABELS[period]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      {has("campaign") && (
        <NativeSelect name="campaign" defaultValue={filter.campaign ?? ""} aria-label="Campaña">
          <NativeSelectOption value="">Todas las campañas</NativeSelectOption>
          {options.campaigns.map((option) => (
            <NativeSelectOption key={option.id} value={option.id}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      {has("technician") && !ownFigures && (
        <NativeSelect name="technician" defaultValue={filter.technician ?? ""} aria-label="Técnico">
          <NativeSelectOption value="">Todos los técnicos</NativeSelectOption>
          {options.technicians.map((option) => (
            <NativeSelectOption key={option.id} value={option.id}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
      {choose("warehouse", "Almacén", "Todos los almacenes", options.warehouses)}
      {choose("supplier", "Proveedor", "Todos los proveedores", options.suppliers)}
      {choose("zone", "Zona", "Todas las zonas", options.zones)}
      {choose("customer", "Cliente", "Todos los clientes", options.customers)}
      {choose("product", "Producto", "Todos los productos", options.products)}
      {has("from") && (
        <DateFilter
          key={`from-${filter.from ?? ""}`}
          name="from"
          label="Desde"
          defaultValue={filter.from ?? ""}
        />
      )}
      {has("to") && (
        <DateFilter key={`to-${filter.to ?? ""}`} name="to" label="Hasta" defaultValue={filter.to ?? ""} />
      )}
    </LiveFilterForm>
  );
}

/** One table: wide screens see it whole; phones, a card per row with its figures under its names. */
function ReportSectionView({ section }: { section: ReportSection }) {
  const names = section.columns.filter((column) => column.kind === "text");
  const figures = section.columns.filter((column) => column.kind !== "text");
  const body = section.totals ? [...section.rows, section.totals] : section.rows;
  const isTotal = (index: number) => section.totals !== undefined && index === section.rows.length;

  return (
    <section className="flex flex-col gap-3">
      {section.title && <h2 className="text-base font-semibold">{section.title}</h2>}
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              {section.columns.map((column) => (
                <TableHead key={column.key} className={cn(isNumeric(column.kind) && "text-right")}>
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {body.map((row, index) => (
              <TableRow key={index} className={cn(isTotal(index) && "bg-muted/40 font-semibold")}>
                {section.columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(isNumeric(column.kind) && "text-right tabular-nums")}
                  >
                    {isTotal(index) && row[column.key] == null
                      ? ""
                      : formatReportValue(column.kind, row[column.key] ?? null)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label={section.title ?? "Filas del reporte"}>
        {body.map((row, index) => (
          <CardListItem key={index} className={cn(isTotal(index) && "bg-muted/40")}>
            <p className="font-medium">
              {names
                .map((column) => row[column.key])
                .filter((value) => value != null && value !== "")
                .join(" · ")}
            </p>
            {figures.map((column) => (
              <CardField key={column.key} label={column.label}>
                {formatReportValue(column.kind, row[column.key] ?? null)}
              </CardField>
            ))}
          </CardListItem>
        ))}
      </CardList>
    </section>
  );
}

/**
 * A report's page: its header once the address is read, then its figures. The export buttons read
 * the filters from the URL, so they follow every change of the filter bar.
 */
export async function ReportScreen({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const report = reportOrNotFound(slug);
  return (
    <>
      <PageHeader
        back={{ href: REPORTS_PATH, label: "Reportes" }}
        title={`${report.number}. ${report.title}`}
        description={report.summary}
        actions={
          <Suspense>
            <ReportExports slug={report.slug} />
          </Suspense>
        }
      />
      <Suspense fallback={<ReportViewSkeleton />}>
        <ReportView slug={slug} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

export function ReportScreenSkeleton() {
  return (
    <>
      <Loading label="Cargando reporte">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-72" />
      </Loading>
      <ReportViewSkeleton />
    </>
  );
}
