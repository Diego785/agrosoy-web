import { ArrowLeftRightIcon, BoxesIcon, ChevronRightIcon, HistoryIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { notePath } from "@/modules/sales/presentation/note-routes";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { can } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { formatDate, formatDocumentNumber, formatQuantity } from "@/shared/presentation/format";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { SearchInput } from "@/shared/presentation/search-input";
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
import type { KardexMovement, StockLot } from "../application/inventory-ports";
import { inventorySettings } from "../application/inventory-settings";
import {
  listInTransit,
  listTechnicianStock,
  listWarehouseStock,
  stockKardex,
  technicianHoldings,
} from "../application/stock-queries";
import { listWarehouses } from "../application/warehouse-use-cases";
import { daysBetween, expiryStatus } from "../domain/stock";
import { inventorySettingsDeps, stockQueryDeps, warehouseDeps } from "./inventory-deps";
import { InventoryStartForm } from "./inventory-start-form";
import { LotExpiryButton } from "./lot-expiry-button";
import {
  STOCK_PATH,
  countPath,
  kardexPath,
  purchasePath,
  technicianStockPath,
  transferPath,
  withdrawalPath,
} from "./inventory-routes";
import {
  EXPIRY_LABELS,
  MOVEMENT_KIND_LABELS,
  stockPresentationLabel,
  stockQuantityLabel,
} from "./stock-labels";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** "F-22", with how close it is to expiring when it is within 90 days. */
function LotCell({ lot, today }: { lot: StockLot; today: string }) {
  const status = expiryStatus(lot.expiresOn, today);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="tabular-nums">{lot.code}</span>
      {lot.expiresOn && (
        <span className="text-xs text-muted-foreground">vence {formatDate(lot.expiresOn)}</span>
      )}
      {status && (
        <Badge variant={status === "expired" ? "destructive" : status === "30" ? "warning" : "info"}>
          {EXPIRY_LABELS[status]}
        </Badge>
      )}
    </span>
  );
}

/**
 * The day inventory starts (D51): administration sets it here; everyone else sees whether it runs.
 */
export async function InventoryStartCard() {
  const actor = await requireActor();
  const { startsOn } = await inventorySettings(inventorySettingsDeps(getDb()), actor);
  const canManage = can(actor, "inventory.manage");
  if (!canManage && startsOn) return null;
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">
          {startsOn ? `El inventario rige desde el ${formatDate(startsOn)}` : "El inventario todavía no rige"}
        </h3>
        <p className="text-sm text-muted-foreground">
          {startsOn
            ? "Las boletas con fecha desde ese día mueven stock; las anteriores, no. El stock inicial de cada almacén sale de su primer conteo."
            : "Hasta fijar la fecha, las boletas no mueven stock. Fíjala el día del conteo inicial de los almacenes."}
        </p>
      </div>
      {canManage && (
        <InventoryStartForm key={startsOn ?? ""} startsOn={startsOn} suggested={todayInBolivia()} />
      )}
    </section>
  );
}

export async function StockTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const today = todayInBolivia();
  const warehouseId = first(params.warehouse) ?? "";
  const text = first(params.q) ?? "";
  const expiring = first(params.lots) === "expiring";
  const [warehouses, rows] = await Promise.all([
    listWarehouses(warehouseDeps(getDb()), actor),
    listWarehouseStock(stockQueryDeps(getDb()), actor, { warehouseId, text, expiring }),
  ]);
  const filtered = Boolean(warehouseId || text || expiring);
  const canManage = can(actor, "inventory.manage");

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={STOCK_PATH} className="flex flex-wrap items-center gap-2">
        <SearchInput
          name="q"
          defaultValue={text}
          placeholder="Producto o código"
          aria-label="Buscar producto"
        />
        <NativeSelect name="warehouse" defaultValue={warehouseId} aria-label="Almacén">
          <NativeSelectOption value="">Todos los almacenes</NativeSelectOption>
          {warehouses.map((warehouse) => (
            <NativeSelectOption key={warehouse.id} value={warehouse.id}>
              {warehouse.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect name="lots" defaultValue={expiring ? "expiring" : ""} aria-label="Lotes">
          <NativeSelectOption value="">Todos los lotes</NativeSelectOption>
          <NativeSelectOption value="expiring">Vencidos o por vencer</NativeSelectOption>
        </NativeSelect>
      </LiveFilterForm>
      {rows.length === 0 ? (
        <EmptyState icon={<BoxesIcon />} title={filtered ? "Sin resultados" : "Todavía no hay stock"}>
          {filtered
            ? "Prueba con otro producto, almacén o lote."
            : "El stock entra con el conteo inicial de cada almacén y con las compras."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead>Lote</TableHead>
                  <TableHead>Almacén</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Kárdex</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={`${row.warehouse.id}|${row.lot.id}`} className="group relative">
                    <TableCell>
                      <Link
                        href={kardexPath(row.warehouse.id, row.presentation.id)}
                        className="font-medium group-hover:text-primary after:absolute after:inset-0"
                      >
                        {stockPresentationLabel(row.presentation)}
                      </Link>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {row.presentation.code}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-x-2">
                        <LotCell lot={row.lot} today={today} />
                        {canManage && (
                          <LotExpiryButton lot={row.lot} product={stockPresentationLabel(row.presentation)} />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.warehouse.name}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {stockQuantityLabel(row.presentation, row.quantity)}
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
          <CardList label="Stock">
            {rows.map((row) => (
              <CardListItem key={`${row.warehouse.id}|${row.lot.id}`} className="relative gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={kardexPath(row.warehouse.id, row.presentation.id)}
                    className="min-w-0 truncate font-medium after:absolute after:inset-0"
                  >
                    {stockPresentationLabel(row.presentation)}
                  </Link>
                  <span className="shrink-0 font-medium tabular-nums">
                    {stockQuantityLabel(row.presentation, row.quantity)}
                  </span>
                </div>
                <CardField label="Lote">
                  <LotCell lot={row.lot} today={today} />
                </CardField>
                <CardField label="Almacén">{row.warehouse.name}</CardField>
                {canManage && (
                  <div className="flex justify-end">
                    <LotExpiryButton lot={row.lot} product={stockPresentationLabel(row.presentation)} />
                  </div>
                )}
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

/** What each technician holds after their withdrawals (D44); nothing shows until someone holds something. */
export async function TechnicianStock() {
  const actor = await requireActor();
  const today = todayInBolivia();
  const rows = await listTechnicianStock(stockQueryDeps(getDb()), actor);
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <UserRoundIcon className="size-4 text-muted-foreground" aria-hidden />
        En manos de técnicos
      </h2>
      <p className="text-sm text-muted-foreground">
        Producto retirado de un almacén que todavía no cubren sus boletas ni volvió al almacén.
      </p>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Técnico</TableHead>
              <TableHead>Producto</TableHead>
              <TableHead>Lote</TableHead>
              <TableHead className="text-right">Cantidad</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.technician.id}|${row.lot.id}`} className="group relative">
                <TableCell>
                  <Link
                    href={technicianStockPath(row.technician.id)}
                    className="font-medium group-hover:text-primary after:absolute after:inset-0"
                  >
                    {row.technician.name}
                  </Link>
                </TableCell>
                <TableCell>{stockPresentationLabel(row.presentation)}</TableCell>
                <TableCell>
                  <LotCell lot={row.lot} today={today} />
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {stockQuantityLabel(row.presentation, row.quantity)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="En manos de técnicos">
        {rows.map((row) => (
          <CardListItem key={`${row.technician.id}|${row.lot.id}`} className="relative gap-2">
            <div className="flex items-center justify-between gap-3">
              <Link
                href={technicianStockPath(row.technician.id)}
                className="min-w-0 truncate font-medium after:absolute after:inset-0"
              >
                {row.technician.name}
              </Link>
              <span className="shrink-0 font-medium tabular-nums">
                {stockQuantityLabel(row.presentation, row.quantity)}
              </span>
            </div>
            <CardField label="Producto">{stockPresentationLabel(row.presentation)}</CardField>
            <CardField label="Lote">
              <LotCell lot={row.lot} today={today} />
            </CardField>
          </CardListItem>
        ))}
      </CardList>
    </section>
  );
}

/** What was shipped between warehouses and has not arrived; nothing shows while nothing travels. */
export async function InTransitStock() {
  const actor = await requireActor();
  const rows = await listInTransit(stockQueryDeps(getDb()), actor);
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <ArrowLeftRightIcon className="size-4 text-muted-foreground" aria-hidden />
        En tránsito
      </h2>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Salió</TableHead>
              <TableHead>De → a</TableHead>
              <TableHead>Producto</TableHead>
              <TableHead>Lote</TableHead>
              <TableHead className="text-right">Cantidad</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={`${row.transferId}|${row.lot.id}|${index}`} className="group relative">
                <TableCell className="text-muted-foreground tabular-nums">
                  {formatDate(row.shippedOn)}
                </TableCell>
                <TableCell>
                  <Link
                    href={transferPath(row.transferId)}
                    className="font-medium group-hover:text-primary after:absolute after:inset-0"
                  >
                    {row.from.name} → {row.to.name}
                  </Link>
                </TableCell>
                <TableCell>{stockPresentationLabel(row.presentation)}</TableCell>
                <TableCell className="tabular-nums">{row.lot.code}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {stockQuantityLabel(row.presentation, row.quantity)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="En tránsito">
        {rows.map((row, index) => (
          <CardListItem key={`${row.transferId}|${row.lot.id}|${index}`} className="relative gap-1">
            <Link href={transferPath(row.transferId)} className="font-medium after:absolute after:inset-0">
              {row.from.name} → {row.to.name}
            </Link>
            <CardField label="Producto">{stockPresentationLabel(row.presentation)}</CardField>
            <CardField label="Cantidad">{stockQuantityLabel(row.presentation, row.quantity)}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </section>
  );
}

/** The stock page while it loads, laid out like `StockTable`. */
export function StockTableSkeleton() {
  return (
    <Loading label="Cargando stock">
      <FiltersSkeleton selects={2} />
      <TableSkeleton
        columns={[
          { shape: "stacked" },
          { shape: "text" },
          { shape: "short" },
          { shape: "short", align: "right" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton lines={2} />
    </Loading>
  );
}

/** The document behind a movement: a link to its page. */
function MovementDocument({
  movement,
  number,
}: {
  movement: Pick<KardexMovement, "kind" | "isReversal" | "isCorrection" | "source">;
  /** A note's number, shown after its kind. */
  number?: number | null;
}) {
  const reversal = movement.isCorrection ? " (corrección)" : movement.isReversal ? " (anulación)" : "";
  const label = `${MOVEMENT_KIND_LABELS[movement.kind]}${number ? ` Nº ${formatDocumentNumber(number)}` : ""}${reversal}`;
  const href =
    movement.source.type === "delivery_note"
      ? notePath(movement.source.id)
      : movement.source.type === "stock_count"
        ? countPath(movement.source.id)
        : movement.source.type === "withdrawal"
          ? withdrawalPath(movement.source.id)
          : movement.source.type === "warehouse_transfer"
            ? transferPath(movement.source.id)
            : movement.source.type === "purchase"
              ? purchasePath(movement.source.id)
              : null;
  if (!href) return <span className="font-medium">{label}</span>;
  return (
    <Link href={href} className="font-medium hover:text-primary hover:underline">
      {label}
    </Link>
  );
}

export async function KardexTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const kardex = await stockKardex(stockQueryDeps(getDb()), actor, {
    warehouseId: first(params.warehouse),
    presentationId: first(params.presentation),
  }).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const { presentation } = kardex;
  const movements = kardex.movements.toReversed();
  const quantity = (value: string) => formatQuantity(value.replace(/^-/, ""));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">
          {stockPresentationLabel(presentation)}{" "}
          <span className="text-muted-foreground">en {kardex.warehouse.name}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          Saldo actual: {stockQuantityLabel(presentation, kardex.movements.at(-1)?.balance ?? "0")}. Lo más
          reciente primero.
        </p>
      </div>
      {movements.length === 0 ? (
        <EmptyState icon={<HistoryIcon />} title="Sin movimientos en este almacén" />
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Fecha</TableHead>
                  <TableHead>Movimiento</TableHead>
                  <TableHead>Lote</TableHead>
                  <TableHead className="text-right">Entra</TableHead>
                  <TableHead className="text-right">Sale</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead>Registró</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((movement) => (
                  <TableRow key={movement.id}>
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(movement.date)}
                    </TableCell>
                    <TableCell>
                      <MovementDocument movement={movement} />
                    </TableCell>
                    <TableCell className="tabular-nums">{movement.lot.code}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {movement.quantity.startsWith("-") ? "" : quantity(movement.quantity)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {movement.quantity.startsWith("-") ? quantity(movement.quantity) : ""}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatQuantity(movement.balance)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{movement.createdByName ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </WideOnly>
          <CardList label="Movimientos">
            {movements.map((movement) => (
              <CardListItem key={movement.id} className="gap-2">
                <div className="flex items-center justify-between gap-3">
                  <MovementDocument movement={movement} />
                  <span className="shrink-0 font-medium tabular-nums">
                    {movement.quantity.startsWith("-") ? "−" : "+"}
                    {quantity(movement.quantity)}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(movement.date)} · lote {movement.lot.code} · saldo{" "}
                  {formatQuantity(movement.balance)}
                </span>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

/** The kardex while it loads, laid out like `KardexTable`. */
export function KardexTableSkeleton() {
  return (
    <Loading label="Cargando kárdex">
      <Skeleton className="h-4 w-64" />
      <TableSkeleton
        columns={[
          { shape: "short", className: "w-28" },
          { shape: "text" },
          { shape: "short" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
          { shape: "text" },
        ]}
      />
      <CardListSkeleton lines={1} />
    </Loading>
  );
}

/** What a technician holds, since when, and every withdrawal, note and return behind it (D44). */
export async function TechnicianHoldings({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const today = todayInBolivia();
  const view = await technicianHoldings(stockQueryDeps(getDb()), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const quantity = (value: string) => formatQuantity(value.replace(/^-/, ""));
  const heldFor = (since: string) => {
    const days = daysBetween(since, today);
    return days === 0 ? "hoy" : days === 1 ? "hace 1 día" : `hace ${days} días`;
  };

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <UserRoundIcon className="size-4 text-muted-foreground" aria-hidden />
            {view.technician.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            Lo que retiró de un almacén y todavía no cubren sus boletas ni volvió al almacén.
          </p>
        </div>
        {view.holdings.length === 0 ? (
          <EmptyState icon={<UserRoundIcon />} title="No tiene producto retirado">
            Lo que retiró ya lo cubrieron sus boletas o volvió al almacén.
          </EmptyState>
        ) : (
          <>
            <WideOnly>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Producto</TableHead>
                    <TableHead>Lote</TableHead>
                    <TableHead className="text-right">Tiene</TableHead>
                    <TableHead>Desde</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.holdings.map((row) => (
                    <TableRow key={row.lot.id}>
                      <TableCell className="font-medium">
                        {stockPresentationLabel(row.presentation)}
                      </TableCell>
                      <TableCell>
                        <LotCell lot={row.lot} today={today} />
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {stockQuantityLabel(row.presentation, row.quantity)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatDate(row.since)}
                        <span className="block text-xs text-muted-foreground">{heldFor(row.since)}</span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </WideOnly>
            <CardList label="Lo que tiene">
              {view.holdings.map((row) => (
                <CardListItem key={row.lot.id} className="gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">
                      {stockPresentationLabel(row.presentation)}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {stockQuantityLabel(row.presentation, row.quantity)}
                    </span>
                  </div>
                  <CardField label="Lote">
                    <LotCell lot={row.lot} today={today} />
                  </CardField>
                  <CardField label="Desde">
                    {formatDate(row.since)} · {heldFor(row.since)}
                  </CardField>
                </CardListItem>
              ))}
            </CardList>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <HistoryIcon className="size-4 text-muted-foreground" aria-hidden />
            Movimientos
          </h2>
          <p className="text-sm text-muted-foreground">
            Sus retiros, las boletas que salieron de lo que tenía y lo que devolvió. Lo más reciente primero.
          </p>
        </div>
        {view.movements.length === 0 ? (
          <EmptyState icon={<HistoryIcon />} title="Todavía no retiró producto" />
        ) : (
          <>
            <WideOnly>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Fecha</TableHead>
                    <TableHead>Movimiento</TableHead>
                    <TableHead>Producto</TableHead>
                    <TableHead>Lote</TableHead>
                    <TableHead className="text-right">Entra</TableHead>
                    <TableHead className="text-right">Sale</TableHead>
                    <TableHead className="text-right">Saldo del lote</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.movements.map((movement) => (
                    <TableRow key={movement.id}>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {formatDate(movement.date)}
                      </TableCell>
                      <TableCell>
                        <MovementDocument movement={movement} number={movement.note?.number} />
                        {movement.note && (
                          <span className="block text-xs text-muted-foreground">
                            {movement.note.customerName}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{stockPresentationLabel(movement.presentation)}</TableCell>
                      <TableCell className="tabular-nums">{movement.lot.code}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {movement.quantity.startsWith("-") ? "" : quantity(movement.quantity)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {movement.quantity.startsWith("-") ? quantity(movement.quantity) : ""}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatQuantity(movement.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </WideOnly>
            <CardList label="Movimientos">
              {view.movements.map((movement) => (
                <CardListItem key={movement.id} className="gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <MovementDocument movement={movement} number={movement.note?.number} />
                    <span className="shrink-0 font-medium tabular-nums">
                      {movement.quantity.startsWith("-") ? "−" : "+"}
                      {quantity(movement.quantity)}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDate(movement.date)}
                    {movement.note && ` · ${movement.note.customerName}`} ·{" "}
                    {stockPresentationLabel(movement.presentation)} · lote {movement.lot.code} · saldo{" "}
                    {formatQuantity(movement.balance)}
                  </span>
                </CardListItem>
              ))}
            </CardList>
          </>
        )}
      </section>
    </div>
  );
}

/** The technician's page while it loads, laid out like `TechnicianHoldings`. */
export function TechnicianHoldingsSkeleton() {
  return (
    <Loading label="Cargando lo que tiene el técnico" className="gap-8">
      <Skeleton className="h-4 w-64" />
      <TableSkeleton
        rows={3}
        columns={[
          { shape: "text" },
          { shape: "short" },
          { shape: "short", align: "right" },
          { shape: "short" },
        ]}
      />
      <CardListSkeleton rows={3} lines={2} />
    </Loading>
  );
}
