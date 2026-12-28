import { ChevronRightIcon, ClipboardCheckIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { can } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { Quantity } from "@/shared/domain/quantity";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatQuantity } from "@/shared/presentation/format";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { CardListSkeleton, Loading, Skeleton, TableSkeleton } from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import {
  canEnterCount,
  countFormOptions,
  getCount,
  listCounts,
  openCountOptions,
} from "../application/count-use-cases";
import type { CountLineView, CountView } from "../application/inventory-ports";
import { listWarehouses } from "../application/warehouse-use-cases";
import type { CountStatus } from "../domain/count";
import {
  CountLineForm,
  DecideCountForm,
  OpenCountForm,
  ReopenCountButton,
  RemoveCountLineButton,
  SubmitCountButton,
} from "./count-forms";
import { countDeps, warehouseDeps } from "./inventory-deps";
import { countPath } from "./inventory-routes";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";

const STATUS_LOOK: Record<
  CountStatus,
  { label: string; variant: "info" | "warning" | "success" | "neutral" }
> = {
  open: { label: "Contando", variant: "info" },
  submitted: { label: "Por aprobar", variant: "warning" },
  approved: { label: "Aprobado", variant: "success" },
  cancelled: { label: "Anulado", variant: "neutral" },
};

function StatusBadge({ status }: { status: CountStatus }) {
  const look = STATUS_LOOK[status];
  return <Badge variant={look.variant}>{look.label}</Badge>;
}

export async function CountsTable() {
  const actor = await requireActor();
  const counts = await listCounts(countDeps(getDb()), actor);
  if (counts.length === 0) {
    return (
      <EmptyState icon={<ClipboardCheckIcon />} title="Todavía no hay conteos">
        {can(actor, "inventory.manage") ? "El primer conteo de cada almacén es su stock inicial." : undefined}
      </EmptyState>
    );
  }
  return (
    <>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Fecha</TableHead>
              <TableHead>Almacén</TableHead>
              <TableHead className="text-right">Lotes contados</TableHead>
              <TableHead>Abrió</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {counts.map((count) => (
              <TableRow key={count.id} className="group relative">
                <TableCell className="text-muted-foreground tabular-nums">
                  {formatDate(count.countDate)}
                </TableCell>
                <TableCell>
                  <Link
                    href={countPath(count.id)}
                    className="font-medium group-hover:text-primary after:absolute after:inset-0"
                  >
                    {count.warehouse.name}
                  </Link>
                  {count.isOpening && (
                    <span className="ml-2 text-xs text-muted-foreground">stock inicial</span>
                  )}
                  {count.partial && <span className="ml-2 text-xs text-muted-foreground">parcial</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{count.lineCount}</TableCell>
                <TableCell className="text-muted-foreground">{count.openedByName ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge status={count.status} />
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
      <CardList label="Conteos">
        {counts.map((count) => (
          <CardListItem key={count.id} className="relative gap-2">
            <div className="flex items-center justify-between gap-3">
              <Link
                href={countPath(count.id)}
                className="min-w-0 truncate font-medium after:absolute after:inset-0"
              >
                {count.warehouse.name}
              </Link>
              <StatusBadge status={count.status} />
            </div>
            <CardField label="Fecha">
              {formatDate(count.countDate)}
              {count.isOpening ? " · stock inicial" : count.partial ? " · parcial" : ""}
            </CardField>
            <CardField label="Lotes contados">{count.lineCount}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

export function CountsTableSkeleton() {
  return (
    <Loading label="Cargando conteos">
      <TableSkeleton
        rows={4}
        columns={[
          { shape: "short", className: "w-28" },
          { shape: "text" },
          { shape: "short", align: "right" },
          { shape: "text" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton rows={4} lines={2} />
    </Loading>
  );
}

export async function NewCount() {
  const actor = await requireActor();
  const db = getDb();
  const [warehouses, { presentations, openedWarehouseIds }] = await Promise.all([
    listWarehouses(warehouseDeps(db), actor),
    openCountOptions(countDeps(db), actor),
  ]);
  return (
    <OpenCountForm
      warehouses={warehouses
        .filter((warehouse) => warehouse.isActive)
        .map(({ id, name }) => ({ id, name, opened: openedWarehouseIds.includes(id) }))}
      presentations={presentations}
      today={todayInBolivia()}
    />
  );
}

/** "−3", "+2" or "0", in the presentation's unit. */
function difference(line: CountLineView): { text: string; tone: string } {
  const value = Quantity.parse(line.counted ?? "0").subtract(Quantity.parse(line.system ?? "0"));
  if (value.isZero()) return { text: "0", tone: "text-muted-foreground" };
  const text = formatQuantity(
    value.isNegative() ? value.negate().toDecimalString() : value.toDecimalString(),
  );
  return value.isNegative()
    ? { text: `−${text}`, tone: "text-destructive" }
    : { text: `+${text}`, tone: "text-success" };
}

function CountLines({
  count,
  withSystem,
  removable,
}: {
  count: CountView;
  withSystem: boolean;
  removable: boolean;
}) {
  if (count.lines.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no se anotó ningún lote.</p>;
  }
  const counted = (line: CountLineView) =>
    line.counted === null ? (
      <span className="text-muted-foreground">No contado</span>
    ) : (
      stockQuantityLabel(line.presentation, line.counted)
    );
  return (
    <>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Producto</TableHead>
              <TableHead>Lote</TableHead>
              {withSystem && <TableHead className="text-right">Antes del conteo</TableHead>}
              <TableHead className="text-right">Contado</TableHead>
              {withSystem && <TableHead className="text-right">Diferencia</TableHead>}
              {removable && (
                <TableHead className="w-12">
                  <span className="sr-only">Quitar</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {count.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  <span className="font-medium">{stockPresentationLabel(line.presentation)}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {line.presentation.code}
                  </span>
                </TableCell>
                <TableCell className="tabular-nums">
                  {line.lot.code}
                  {line.lot.expiresOn && (
                    <span className="block text-xs text-muted-foreground">
                      vence {formatDate(line.lot.expiresOn)}
                    </span>
                  )}
                </TableCell>
                {withSystem && (
                  <TableCell className="text-right tabular-nums">
                    {stockQuantityLabel(line.presentation, line.system ?? "0")}
                  </TableCell>
                )}
                <TableCell className="text-right font-medium tabular-nums">{counted(line)}</TableCell>
                {withSystem && (
                  <TableCell className={`text-right font-medium tabular-nums ${difference(line).tone}`}>
                    {difference(line).text}
                  </TableCell>
                )}
                {removable && (
                  <TableCell>
                    <RemoveCountLineButton
                      countId={count.id}
                      lineId={line.id}
                      label={`el lote ${line.lot.code}`}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Lotes">
        {count.lines.map((line) => (
          <CardListItem key={line.id} className="gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {stockPresentationLabel(line.presentation)}
              </span>
              {removable && (
                <RemoveCountLineButton
                  countId={count.id}
                  lineId={line.id}
                  label={`el lote ${line.lot.code}`}
                />
              )}
            </div>
            <CardField label="Lote">{line.lot.code}</CardField>
            {withSystem && (
              <CardField label="Antes del conteo">
                {stockQuantityLabel(line.presentation, line.system ?? "0")}
              </CardField>
            )}
            <CardField label="Contado">{counted(line)}</CardField>
            {withSystem && (
              <CardField label="Diferencia">
                <span className={difference(line).tone}>{difference(line).text}</span>
              </CardField>
            )}
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

export async function CountDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const deps = countDeps(getDb());
  const count = await getCount(deps, actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const canManage = can(actor, "inventory.manage");
  const canEnter = count.status === "open" && canEnterCount(actor, count);
  const { presentations: all } = canEnter ? await countFormOptions(deps, actor) : { presentations: [] };
  const presentations =
    count.products.length > 0
      ? all.filter((presentation) => count.products.some((product) => product.id === presentation.id))
      : all;

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">{count.warehouse.name}</h2>
          <StatusBadge status={count.status} />
          {count.isOpening && <Badge variant="info">Stock inicial</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          Conteo del {formatDate(count.countDate)}
          {count.openedByName ? `, abierto por ${count.openedByName}` : ""}.
          {count.status === "open" &&
            (canEnter
              ? " Anota cada lote que encuentres; el sistema no te muestra lo que tiene registrado."
              : " El encargado del almacén está contando.")}
          {count.status === "submitted" &&
            (canManage
              ? " Ya se terminó de contar: revisa las diferencias y apruébalas, o pide que se vuelva a contar."
              : " Terminado; espera que administración apruebe las diferencias.")}
          {count.reason && ` Motivo: ${count.reason}`}
        </p>
        {count.isOpening && count.status !== "approved" && (
          <p className="text-sm font-medium">
            Es el primer conteo de este almacén: al aprobarlo, lo contado queda como stock inicial.
          </p>
        )}
        {count.products.length > 0 && (
          <div className="flex flex-col gap-1.5 text-sm">
            <p className="font-medium">
              Conteo parcial: solo cambian estos productos, lo demás queda como está.
            </p>
            {(count.status === "open" || count.status === "submitted") && (
              <p className="text-muted-foreground">
                Lo que anotes reemplaza lo que el sistema tiene de ellos; no se suma. Anota todos sus lotes:
                el que falte queda en 0.
              </p>
            )}
            <ul className="flex flex-wrap gap-1.5">
              {count.products.map((product) => (
                <li key={product.id}>
                  <Badge variant="secondary">
                    {product.code} · {stockPresentationLabel(product)}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {canEnter && <CountLineForm countId={count.id} presentations={presentations} />}

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Lotes</h3>
        <CountLines
          count={count}
          withSystem={count.status !== "open" && (canManage || count.status === "approved")}
          removable={canEnter}
        />
      </section>

      {canEnter && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            Al terminar, ya no se pueden cambiar los lotes, salvo que administración pida volver a contar.
          </p>
          <div>
            <SubmitCountButton countId={count.id} />
          </div>
        </div>
      )}

      {canManage && (count.status === "open" || count.status === "submitted") && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">{count.status === "submitted" ? "Aprobar" : "Anular"}</h3>
          {count.status === "submitted" && (
            <>
              <p className="text-sm text-muted-foreground">
                Cada diferencia ajusta el stock con la fecha del conteo. Un lote que el sistema tenía y nadie
                contó cuenta como faltante.
              </p>
              <div>
                <ReopenCountButton countId={count.id} />
              </div>
            </>
          )}
          <DecideCountForm countId={count.id} canApprove={count.status === "submitted"} />
        </section>
      )}
    </div>
  );
}

export function CountDetailSkeleton() {
  return (
    <Loading label="Cargando conteo" className="max-w-4xl gap-6">
      <Skeleton className="h-20 w-full rounded-xl" />
      <FormSectionSkeleton>
        <Skeleton className="h-9 w-full rounded-lg" />
      </FormSectionSkeleton>
      <TableSkeleton
        rows={4}
        columns={[{ shape: "stacked" }, { shape: "short" }, { shape: "short", align: "right" }]}
      />
    </Loading>
  );
}
