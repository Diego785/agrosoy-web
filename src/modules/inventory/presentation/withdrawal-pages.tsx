import { ChevronRightIcon, PackageMinusIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { assertCan } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatDateTime } from "@/shared/presentation/format";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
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
import type { WithdrawalListItem } from "../application/inventory-ports";
import {
  canConfirmWithdrawal,
  canVoidWithdrawal,
  getWithdrawal,
  listWithdrawals,
} from "../application/withdrawal-use-cases";
import type { WithdrawalStatus } from "../domain/withdrawal";
import { drizzleStockReader } from "../infrastructure/drizzle-stock-reader";
import { withdrawalDeps } from "./inventory-deps";
import { WITHDRAWALS_PATH, withdrawalPath } from "./inventory-routes";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";
import { ConfirmWithdrawalButton, VoidWithdrawalForm, WithdrawalForm } from "./withdrawal-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const STATUS_LOOK: Record<WithdrawalStatus, { label: string; variant: "warning" | "success" | "neutral" }> = {
  recorded: { label: "Por confirmar", variant: "warning" },
  confirmed: { label: "Confirmado", variant: "success" },
  voided: { label: "Anulado", variant: "neutral" },
};

function StatusBadge({ status }: { status: WithdrawalStatus }) {
  const look = STATUS_LOOK[status];
  return <Badge variant={look.variant}>{look.label}</Badge>;
}

const directionLabel = (withdrawal: Pick<WithdrawalListItem, "direction">) =>
  withdrawal.direction === "out" ? "Retiro" : "Devolución al almacén";

export async function WithdrawalsTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const status = first(params.status) ?? "";
  const withdrawals = await listWithdrawals(withdrawalDeps(getDb()), actor, { status: status || undefined });

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={WITHDRAWALS_PATH} className="flex flex-wrap items-center gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Estado">
          <NativeSelectOption value="">Todos</NativeSelectOption>
          <NativeSelectOption value="recorded">Por confirmar</NativeSelectOption>
          <NativeSelectOption value="confirmed">Confirmados</NativeSelectOption>
          <NativeSelectOption value="voided">Anulados</NativeSelectOption>
        </NativeSelect>
      </LiveFilterForm>
      {withdrawals.length === 0 ? (
        <EmptyState icon={<PackageMinusIcon />} title={status ? "Sin resultados" : "Todavía no hay retiros"}>
          {status ? "Prueba con otro estado." : "Aquí queda el producto que sale de un almacén sin boleta."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Fecha</TableHead>
                  <TableHead>Movimiento</TableHead>
                  <TableHead>Técnico</TableHead>
                  <TableHead>Almacén</TableHead>
                  <TableHead className="text-right">Productos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Abrir</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withdrawals.map((withdrawal) => (
                  <TableRow key={withdrawal.id} className="group relative">
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(withdrawal.withdrawalDate)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={withdrawalPath(withdrawal.id)}
                        className="font-medium group-hover:text-primary after:absolute after:inset-0"
                      >
                        {directionLabel(withdrawal)}
                      </Link>
                    </TableCell>
                    <TableCell>{withdrawal.technician.name}</TableCell>
                    <TableCell className="text-muted-foreground">{withdrawal.warehouse.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{withdrawal.lineCount}</TableCell>
                    <TableCell>
                      <StatusBadge status={withdrawal.status} />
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
          <CardList label="Retiros">
            {withdrawals.map((withdrawal) => (
              <CardListItem key={withdrawal.id} className="relative gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={withdrawalPath(withdrawal.id)}
                    className="min-w-0 truncate font-medium after:absolute after:inset-0"
                  >
                    {directionLabel(withdrawal)} · {withdrawal.technician.name}
                  </Link>
                  <StatusBadge status={withdrawal.status} />
                </div>
                <CardField label="Fecha">{formatDate(withdrawal.withdrawalDate)}</CardField>
                <CardField label="Almacén">{withdrawal.warehouse.name}</CardField>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

export function WithdrawalsTableSkeleton() {
  return (
    <Loading label="Cargando retiros">
      <FiltersSkeleton selects={1} search={false} />
      <TableSkeleton
        rows={5}
        columns={[
          { shape: "short", className: "w-28" },
          { shape: "text" },
          { shape: "text" },
          { shape: "short" },
          { shape: "short", align: "right" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton lines={2} />
    </Loading>
  );
}

export async function NewWithdrawal({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  assertCan(actor, "inventory.withdraw");
  const direction = first(params.direction) === "back" ? "back" : "out";
  const db = getDb();
  const deps = withdrawalDeps(db);
  const reader = drizzleStockReader(db);
  const [warehouses, technicians, presentations, warehouseStock, technicianStock] = await Promise.all([
    deps.warehouses.list(),
    deps.lookups.keeperCandidates(),
    deps.lookups.presentationOptions(),
    reader.warehouseStock({}),
    reader.technicianStock(),
  ]);
  const self = actor.role === "sales_technician" ? { id: actor.id, name: actor.name } : null;
  return (
    <WithdrawalForm
      // The direction changes what the form offers, so it starts over.
      key={direction}
      direction={direction}
      warehouses={warehouses.filter((warehouse) => warehouse.isActive).map(({ id, name }) => ({ id, name }))}
      technicians={technicians}
      self={self}
      presentations={presentations}
      held={[
        ...warehouseStock.map((row) => ({
          at: row.warehouse.id,
          presentationId: row.presentation.id,
          lot: row.lot,
          quantity: row.quantity,
        })),
        ...technicianStock.map((row) => ({
          at: `technician:${row.technician.id}`,
          presentationId: row.presentation.id,
          lot: row.lot,
          quantity: row.quantity,
        })),
      ]}
      today={todayInBolivia()}
    />
  );
}

export async function WithdrawalDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const withdrawal = await getWithdrawal(withdrawalDeps(getDb()), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const canConfirm = withdrawal.status === "recorded" && canConfirmWithdrawal(actor, withdrawal);
  const canVoid = canVoidWithdrawal(actor, withdrawal);
  const goingOut = withdrawal.direction === "out";

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">{directionLabel(withdrawal)}</h2>
          <StatusBadge status={withdrawal.status} />
          {canConfirm && (
            <span className="ml-auto">
              <ConfirmWithdrawalButton withdrawalId={withdrawal.id} />
            </span>
          )}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs tracking-wide text-muted-foreground uppercase">Técnico</dt>
            <dd className="mt-1 font-medium">{withdrawal.technician.name}</dd>
          </div>
          <div>
            <dt className="text-xs tracking-wide text-muted-foreground uppercase">
              {goingOut ? "Sale de" : "Vuelve a"}
            </dt>
            <dd className="mt-1 font-medium">{withdrawal.warehouse.name}</dd>
          </div>
          <div>
            <dt className="text-xs tracking-wide text-muted-foreground uppercase">Fecha</dt>
            <dd className="mt-1 font-medium tabular-nums">{formatDate(withdrawal.withdrawalDate)}</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          Registró {withdrawal.recordedByName ?? "—"}.
          {withdrawal.confirmed &&
            ` Confirmó ${withdrawal.confirmed.byName ?? "—"} el ${formatDateTime(withdrawal.confirmed.at)}.`}
          {withdrawal.status === "recorded" && " Falta que el encargado del almacén lo confirme."}
          {withdrawal.voided && ` Anulado: ${withdrawal.voided.reason}.`}
          {withdrawal.observations && ` Obs.: ${withdrawal.observations}`}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Productos</h3>
        <WideOnly>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead>Lote</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {withdrawal.lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="font-medium">{stockPresentationLabel(line.presentation)}</TableCell>
                  <TableCell className="tabular-nums">{line.lot.code}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {stockQuantityLabel(line.presentation, line.quantity)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </WideOnly>
        <CardList label="Productos">
          {withdrawal.lines.map((line) => (
            <CardListItem key={line.id} className="gap-1">
              <span className="font-medium">{stockPresentationLabel(line.presentation)}</span>
              <CardField label="Lote">{line.lot.code}</CardField>
              <CardField label="Cantidad">{stockQuantityLabel(line.presentation, line.quantity)}</CardField>
            </CardListItem>
          ))}
        </CardList>
      </section>

      {canVoid && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">Anular</h3>
          <p className="text-sm text-muted-foreground">
            El stock vuelve a donde estaba. No se puede si el técnico ya vendió ese producto con boletas.
          </p>
          <VoidWithdrawalForm withdrawalId={withdrawal.id} />
        </section>
      )}
    </div>
  );
}

export function WithdrawalDetailSkeleton() {
  return (
    <Loading label="Cargando retiro" className="max-w-4xl gap-6">
      <Skeleton className="h-28 w-full rounded-xl" />
      <FormSectionSkeleton>
        <Skeleton className="h-9 w-full rounded-lg" />
      </FormSectionSkeleton>
    </Loading>
  );
}
