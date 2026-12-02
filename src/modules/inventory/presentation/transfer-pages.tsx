import { ArrowLeftRightIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { isDomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatQuantity } from "@/shared/presentation/format";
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
import type { TransferListItem } from "../application/inventory-ports";
import {
  canReceive,
  canShipFrom,
  canVoidTransfer,
  getTransfer,
  listTransfers,
} from "../application/transfer-use-cases";
import { daysBetween } from "../domain/stock";
import { isOverdue, missing, type TransferStatus } from "../domain/transfer";
import { drizzleStockReader } from "../infrastructure/drizzle-stock-reader";
import { inventoryLookups } from "../infrastructure/inventory-lookups";
import { transferDeps } from "./inventory-deps";
import { NEW_TRANSFER_PATH, TRANSFERS_PATH, transferPath } from "./inventory-routes";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";
import { ReceiveTransferForm, TransferForm, VoidTransferForm } from "./transfer-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const STATUS_LOOK: Record<TransferStatus, { label: string; variant: "info" | "success" | "neutral" }> = {
  in_transit: { label: "En tránsito", variant: "info" },
  received: { label: "Recibido", variant: "success" },
  voided: { label: "Anulado", variant: "neutral" },
};

/** Its status, flagged when it has been in transit more than 3 days, or arrived short. */
function StatusBadges({
  transfer,
  today,
}: {
  transfer: Pick<TransferListItem, "status" | "shippedOn"> & { hasDifferences?: boolean };
  today: string;
}) {
  const look = STATUS_LOOK[transfer.status];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge variant={look.variant}>{look.label}</Badge>
      {isOverdue(transfer, today) && (
        <Badge variant="warning">Hace {daysBetween(transfer.shippedOn, today)} días</Badge>
      )}
      {transfer.hasDifferences && <Badge variant="destructive">Con diferencias</Badge>}
    </span>
  );
}

export async function TransfersTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const today = todayInBolivia();
  const status = first(params.status) ?? "";
  const transfers = await listTransfers(transferDeps(getDb()), actor, { status: status || undefined });

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={TRANSFERS_PATH} className="flex flex-wrap items-center gap-2">
        <NativeSelect name="status" defaultValue={status} aria-label="Estado">
          <NativeSelectOption value="">Todos</NativeSelectOption>
          <NativeSelectOption value="in_transit">En tránsito</NativeSelectOption>
          <NativeSelectOption value="received">Recibidos</NativeSelectOption>
          <NativeSelectOption value="voided">Anulados</NativeSelectOption>
        </NativeSelect>
      </LiveFilterForm>
      {transfers.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRightIcon />}
          title={status ? "Sin resultados" : "Todavía no hay traspasos"}
        >
          {status ? "Prueba con otro estado." : "Aquí queda el producto que se mueve de un almacén a otro."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Salió</TableHead>
                  <TableHead>De → a</TableHead>
                  <TableHead className="text-right">Productos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Abrir</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfers.map((transfer) => (
                  <TableRow key={transfer.id} className="group relative">
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(transfer.shippedOn)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={transferPath(transfer.id)}
                        className="font-medium group-hover:text-primary after:absolute after:inset-0"
                      >
                        {transfer.from.name} → {transfer.to.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{transfer.lineCount}</TableCell>
                    <TableCell>
                      <StatusBadges transfer={transfer} today={today} />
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
          <CardList label="Traspasos">
            {transfers.map((transfer) => (
              <CardListItem key={transfer.id} className="relative gap-2">
                <Link href={transferPath(transfer.id)} className="font-medium after:absolute after:inset-0">
                  {transfer.from.name} → {transfer.to.name}
                </Link>
                <StatusBadges transfer={transfer} today={today} />
                <CardField label="Salió">{formatDate(transfer.shippedOn)}</CardField>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

export function TransfersTableSkeleton() {
  return (
    <Loading label="Cargando traspasos">
      <FiltersSkeleton selects={1} search={false} />
      <TableSkeleton
        rows={5}
        columns={[
          { shape: "short", className: "w-28" },
          { shape: "text" },
          { shape: "short", align: "right" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton lines={2} />
    </Loading>
  );
}

/** Only who can ship from some warehouse (its keeper, or administration) is offered one (D56). */
export async function NewTransferButton() {
  const actor = await requireActor();
  const warehouses = await transferDeps(getDb()).warehouses.list();
  const canShip = warehouses.some(
    (warehouse) => warehouse.isActive && canShipFrom(actor, { keeperId: warehouse.keeper?.id ?? null }),
  );
  if (!canShip) return null;
  return (
    <Link href={NEW_TRANSFER_PATH} className={buttonVariants()}>
      <PlusIcon aria-hidden />
      Nuevo traspaso
    </Link>
  );
}

export async function NewTransfer() {
  const actor = await requireActor();
  const db = getDb();
  const deps = transferDeps(db);
  const reader = drizzleStockReader(db);
  const [warehouses, presentations, stock] = await Promise.all([
    deps.warehouses.list(),
    inventoryLookups(db).presentationOptions(),
    reader.warehouseStock({}),
  ]);
  const options = warehouses
    .filter((warehouse) => warehouse.isActive)
    .map((warehouse) => ({
      id: warehouse.id,
      name: warehouse.name,
      canShip: canShipFrom(actor, { keeperId: warehouse.keeper?.id ?? null }),
    }));
  if (!options.some((warehouse) => warehouse.canShip)) {
    return (
      <EmptyState icon={<ArrowLeftRightIcon />} title="No tienes un almacén desde el cual enviar">
        Un traspaso lo envía el encargado del almacén de donde sale el producto, o administración.
      </EmptyState>
    );
  }
  return (
    <TransferForm
      warehouses={options}
      presentations={presentations}
      held={stock.map((row) => ({
        at: row.warehouse.id,
        presentationId: row.presentation.id,
        lot: row.lot,
        quantity: row.quantity,
      }))}
      today={todayInBolivia()}
    />
  );
}

export async function TransferDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const today = todayInBolivia();
  const transfer = await getTransfer(transferDeps(getDb()), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const received = transfer.status === "received";
  const shortOf = (line: (typeof transfer.lines)[number]) =>
    missing(Quantity.parse(line.quantity), line.received === null ? null : Quantity.parse(line.received));

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">
            {transfer.from.name} → {transfer.to.name}
          </h2>
          <StatusBadges
            transfer={{
              ...transfer,
              hasDifferences: transfer.lines.some((line) => shortOf(line).isPositive()),
            }}
            today={today}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          Salió el {formatDate(transfer.shippedOn)}
          {transfer.shippedByName ? `, envió ${transfer.shippedByName}` : ""}.
          {transfer.receivedOn &&
            ` Llegó el ${formatDate(transfer.receivedOn)}${transfer.receivedByName ? `, recibió ${transfer.receivedByName}` : ""}.`}
          {transfer.status === "in_transit" && " Falta que el encargado del almacén de destino lo reciba."}
          {transfer.receiptNote && ` Nota de llegada: ${transfer.receiptNote}`}
          {transfer.voided && ` Anulado: ${transfer.voided.reason}.`}
          {transfer.observations && ` Obs.: ${transfer.observations}`}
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
                <TableHead className="text-right">Salió</TableHead>
                {received && <TableHead className="text-right">Llegó</TableHead>}
                {received && <TableHead className="text-right">Diferencia</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {transfer.lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="font-medium">{stockPresentationLabel(line.presentation)}</TableCell>
                  <TableCell className="tabular-nums">{line.lot.code}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {stockQuantityLabel(line.presentation, line.quantity)}
                  </TableCell>
                  {received && (
                    <TableCell className="text-right tabular-nums">
                      {stockQuantityLabel(line.presentation, line.received ?? "0")}
                    </TableCell>
                  )}
                  {received && (
                    <TableCell
                      className={`text-right font-medium tabular-nums ${shortOf(line).isPositive() ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {shortOf(line).isPositive()
                        ? `−${formatQuantity(shortOf(line).toDecimalString())}`
                        : "0"}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </WideOnly>
        <CardList label="Productos">
          {transfer.lines.map((line) => (
            <CardListItem key={line.id} className="gap-1">
              <span className="font-medium">{stockPresentationLabel(line.presentation)}</span>
              <CardField label="Lote">{line.lot.code}</CardField>
              <CardField label="Salió">{stockQuantityLabel(line.presentation, line.quantity)}</CardField>
              {received && (
                <CardField label="Llegó">
                  {stockQuantityLabel(line.presentation, line.received ?? "0")}
                </CardField>
              )}
            </CardListItem>
          ))}
        </CardList>
      </section>

      {canReceive(actor, transfer) && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">Recibir</h3>
          <p className="text-sm text-muted-foreground">
            Anota lo que llegó de cada lote. Lo que falte queda como diferencia para que administración lo
            revise.
          </p>
          <ReceiveTransferForm transfer={transfer} today={today} />
        </section>
      )}

      {canVoidTransfer(actor, transfer) && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">Anular</h3>
          <p className="text-sm text-muted-foreground">
            Mientras está en tránsito: el producto vuelve al almacén de origen.
          </p>
          <VoidTransferForm transferId={transfer.id} />
        </section>
      )}
    </div>
  );
}

export function TransferDetailSkeleton() {
  return (
    <Loading label="Cargando traspaso" className="max-w-4xl gap-6">
      <Skeleton className="h-24 w-full rounded-xl" />
      <FormSectionSkeleton>
        <Skeleton className="h-9 w-full rounded-lg" />
      </FormSectionSkeleton>
    </Loading>
  );
}
