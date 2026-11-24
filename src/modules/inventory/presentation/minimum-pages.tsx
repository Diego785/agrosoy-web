import { TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { Badge } from "@/shared/presentation/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import { listStockMinimums } from "../application/minimum-use-cases";
import { inventoryLookups } from "../infrastructure/inventory-lookups";
import { minimumDeps } from "./inventory-deps";
import { BELOW_MINIMUM_ID, kardexPath } from "./inventory-routes";
import { RemoveMinimumButton, StockMinimumForm } from "./minimum-forms";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** On the warehouse's page: its minimums, what it holds of each, and the form to set one (D58). */
export async function WarehouseMinimums({ warehouseId }: { warehouseId: string }) {
  const actor = await requireActor();
  const db = getDb();
  const [minimums, presentations] = await Promise.all([
    listStockMinimums(minimumDeps(db), actor, { warehouseId }),
    inventoryLookups(db).presentationOptions(),
  ]);
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">Stock mínimo</h3>
        <p className="text-sm text-muted-foreground">
          Solo para los productos que quieras vigilar: avisa en Inicio y en Stock cuando el almacén tiene
          menos.
        </p>
      </div>
      {minimums.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {minimums.map((row) => (
            <li key={row.presentation.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{stockPresentationLabel(row.presentation)}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  Mínimo {stockQuantityLabel(row.presentation, row.minimum)} · hay{" "}
                  {stockQuantityLabel(row.presentation, row.held)}
                </span>
              </span>
              {row.below && <Badge variant="warning">Bajo el mínimo</Badge>}
              <RemoveMinimumButton
                warehouseId={warehouseId}
                presentationId={row.presentation.id}
                label={stockPresentationLabel(row.presentation)}
              />
            </li>
          ))}
        </ul>
      )}
      <StockMinimumForm warehouseId={warehouseId} presentations={presentations} />
    </section>
  );
}

/** On the stock page: what each warehouse holds less of than its minimum. */
export async function BelowMinimumStock({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const rows = (
    await listStockMinimums(minimumDeps(getDb()), actor, {
      warehouseId: first(params.warehouse) || undefined,
    })
  ).filter((row) => row.below);
  if (rows.length === 0) return null;
  return (
    <section id={BELOW_MINIMUM_ID} className="flex scroll-mt-20 flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <TriangleAlertIcon className="size-4 text-warning" aria-hidden />
        Bajo el mínimo
      </h2>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Producto</TableHead>
              <TableHead>Almacén</TableHead>
              <TableHead className="text-right">Hay</TableHead>
              <TableHead className="text-right">Mínimo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.warehouse.id}|${row.presentation.id}`} className="group relative">
                <TableCell>
                  <Link
                    href={kardexPath(row.warehouse.id, row.presentation.id)}
                    className="font-medium group-hover:text-primary after:absolute after:inset-0"
                  >
                    {stockPresentationLabel(row.presentation)}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{row.warehouse.name}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {stockQuantityLabel(row.presentation, row.held)}
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums">
                  {stockQuantityLabel(row.presentation, row.minimum)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Bajo el mínimo">
        {rows.map((row) => (
          <CardListItem key={`${row.warehouse.id}|${row.presentation.id}`} className="relative gap-1">
            <Link
              href={kardexPath(row.warehouse.id, row.presentation.id)}
              className="font-medium after:absolute after:inset-0"
            >
              {stockPresentationLabel(row.presentation)}
            </Link>
            <CardField label="Almacén">{row.warehouse.name}</CardField>
            <CardField label="Hay">{stockQuantityLabel(row.presentation, row.held)}</CardField>
            <CardField label="Mínimo">{stockQuantityLabel(row.presentation, row.minimum)}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </section>
  );
}
