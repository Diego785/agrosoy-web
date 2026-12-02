import { ChevronRightIcon, WarehouseIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { can } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { EmptyState } from "@/shared/presentation/empty-state";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import {
  CardListSkeleton,
  FieldsSkeleton,
  Loading,
  Skeleton,
  TableSkeleton,
} from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import type { Warehouse } from "../application/inventory-ports";
import { getWarehouse, listWarehouses, warehouseFormOptions } from "../application/warehouse-use-cases";
import { warehouseDeps } from "./inventory-deps";
import { editWarehousePath } from "./inventory-routes";
import { WarehouseMinimums } from "./minimum-pages";
import { WarehouseForm } from "./warehouse-form";
import { WarehouseStatusButton } from "./warehouse-status-button";

const deps = () => warehouseDeps(getDb());

/** "Liz Rojas", or "Liz Rojas (desactivado)" for a keeper who no longer has access. */
function keeperName(warehouse: Warehouse) {
  if (!warehouse.keeper) return <span className="text-muted-foreground">Sin encargado</span>;
  return warehouse.keeper.isActive ? warehouse.keeper.name : `${warehouse.keeper.name} (desactivado)`;
}

function StatusBadge({ warehouse }: { warehouse: Warehouse }) {
  return warehouse.isActive ? (
    <Badge variant="success">Activo</Badge>
  ) : (
    <Badge variant="neutral">Desactivado</Badge>
  );
}

export async function WarehousesTable() {
  const actor = await requireActor();
  const warehouses = await listWarehouses(deps(), actor);
  const canEdit = can(actor, "inventory.manage");

  if (warehouses.length === 0) {
    return (
      <EmptyState icon={<WarehouseIcon />} title="Todavía no hay almacenes">
        {canEdit ? "Crea cada almacén con su zona y su encargado." : undefined}
      </EmptyState>
    );
  }
  // The link covers the row, so the whole row opens the warehouse.
  const name = (warehouse: Warehouse) =>
    canEdit ? (
      <Link
        href={editWarehousePath(warehouse.id)}
        className="font-medium group-hover:text-primary after:absolute after:inset-0"
      >
        {warehouse.name}
      </Link>
    ) : (
      <span className="font-medium">{warehouse.name}</span>
    );

  return (
    <>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Almacén</TableHead>
              <TableHead>Zona</TableHead>
              <TableHead>Encargado</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {warehouses.map((warehouse) => (
              <TableRow key={warehouse.id} className={canEdit ? "group relative" : undefined}>
                <TableCell>{name(warehouse)}</TableCell>
                <TableCell className="text-muted-foreground">{warehouse.zone?.name ?? "—"}</TableCell>
                <TableCell>{keeperName(warehouse)}</TableCell>
                <TableCell>
                  <StatusBadge warehouse={warehouse} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {canEdit && (
                    <ChevronRightIcon
                      className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Almacenes">
        {warehouses.map((warehouse) => (
          <CardListItem key={warehouse.id} className={canEdit ? "relative gap-2" : "gap-2"}>
            <div className="flex items-center gap-3">
              <span className="flex min-w-0 flex-1 items-center">{name(warehouse)}</span>
              <StatusBadge warehouse={warehouse} />
              {canEdit && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
            </div>
            <CardField label="Zona">{warehouse.zone?.name ?? "—"}</CardField>
            <CardField label="Encargado">{keeperName(warehouse)}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

/** The warehouses while they load, laid out like `WarehousesTable`; there are only a few. */
export function WarehousesTableSkeleton() {
  return (
    <Loading label="Cargando almacenes">
      <TableSkeleton
        rows={4}
        columns={[
          { shape: "text" },
          { shape: "short" },
          { shape: "text" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton rows={4} lines={2} />
    </Loading>
  );
}

export async function NewWarehouse() {
  const actor = await requireActor();
  const options = await warehouseFormOptions(deps(), actor);
  return <WarehouseForm zones={options.zones} keepers={options.keepers} />;
}

export async function EditWarehouse({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const warehouse = await getWarehouse(deps(), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const options = await warehouseFormOptions(deps(), actor, warehouse);
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <WarehouseForm warehouse={warehouse} zones={options.zones} keepers={options.keepers} />
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{warehouse.isActive ? "Desactivar" : "Desactivado"}</h3>
          <p className="text-sm text-muted-foreground">
            {warehouse.isActive
              ? "Deja de ofrecerse en boletas, retiros y traspasos; su historial se conserva."
              : "No se ofrece en boletas, retiros ni traspasos. Reactívalo para volver a usarlo."}
          </p>
        </div>
        <WarehouseStatusButton warehouse={warehouse} />
      </section>
      <WarehouseMinimums warehouseId={warehouse.id} />
    </div>
  );
}

/** The warehouse form while it loads, laid out like `WarehouseForm`. */
export function WarehouseFormSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <div
        aria-hidden
        className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
      >
        <div className="flex flex-col gap-4 p-5">
          <FieldsSkeleton rows={[1, 2]} />
        </div>
        <div className="flex gap-3 bg-muted/30 px-5 py-4">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </Loading>
  );
}
