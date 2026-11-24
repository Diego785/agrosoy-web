import { ChevronRightIcon, ShoppingCartIcon, TruckIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentRate } from "@/modules/collections/application/collection-use-cases";
import { drizzleDailyRateRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { FormSectionSkeleton } from "@/shared/presentation/form-section";
import { formatDate, formatMoney, formatRate, trimDecimalZeros } from "@/shared/presentation/format";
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
import { getPurchase, getSupplier, listPurchases, listSuppliers } from "../application/purchase-use-cases";
import { inventoryLookups } from "../infrastructure/inventory-lookups";
import { purchaseDeps } from "./inventory-deps";
import { PURCHASES_PATH, editSupplierPath, purchasePath } from "./inventory-routes";
import { PurchaseForm, SupplierForm, SupplierStatusButton, VoidPurchaseForm } from "./purchase-forms";
import { stockPresentationLabel, stockQuantityLabel } from "./stock-labels";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// --- suppliers ------------------------------------------------------------------------------------

export async function SuppliersTable() {
  const actor = await requireActor();
  const suppliers = await listSuppliers(purchaseDeps(getDb()), actor);
  if (suppliers.length === 0) {
    return <EmptyState icon={<TruckIcon />} title="Todavía no hay proveedores" />;
  }
  return (
    <>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proveedor</TableHead>
              <TableHead>NIT</TableHead>
              <TableHead>Teléfono</TableHead>
              <TableHead>Contacto</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.map((supplier) => (
              <TableRow key={supplier.id} className="group relative">
                <TableCell>
                  <Link
                    href={editSupplierPath(supplier.id)}
                    className="font-medium group-hover:text-primary after:absolute after:inset-0"
                  >
                    {supplier.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{supplier.taxId ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{supplier.phone ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{supplier.contact ?? "—"}</TableCell>
                <TableCell>
                  {supplier.isActive ? (
                    <Badge variant="success">Activo</Badge>
                  ) : (
                    <Badge variant="neutral">Desactivado</Badge>
                  )}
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
      <CardList label="Proveedores">
        {suppliers.map((supplier) => (
          <CardListItem key={supplier.id} className="relative gap-1">
            <Link href={editSupplierPath(supplier.id)} className="font-medium after:absolute after:inset-0">
              {supplier.name}
            </Link>
            <CardField label="NIT">{supplier.taxId ?? "—"}</CardField>
            <CardField label="Teléfono">{supplier.phone ?? "—"}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

export function SuppliersTableSkeleton() {
  return (
    <Loading label="Cargando proveedores">
      <TableSkeleton
        rows={4}
        columns={[
          { shape: "text" },
          { shape: "short" },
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

export async function EditSupplier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const supplier = await getSupplier(purchaseDeps(getDb()), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <SupplierForm supplier={supplier} />
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {supplier.isActive
            ? "Desactivado deja de ofrecerse en las compras nuevas; sus compras se conservan."
            : "No se ofrece en las compras nuevas. Reactívalo para volver a comprarle."}
        </p>
        <SupplierStatusButton supplier={supplier} />
      </section>
    </div>
  );
}

export function SupplierFormSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <Skeleton className="h-64 w-full max-w-xl rounded-xl" />
    </Loading>
  );
}

// --- purchases ------------------------------------------------------------------------------------

export async function PurchasesTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const db = getDb();
  const filter = {
    supplierId: first(params.supplier) || undefined,
    presentationId: first(params.product) || undefined,
    from: first(params.from) || undefined,
    to: first(params.to) || undefined,
  };
  const [purchases, suppliers, presentations] = await Promise.all([
    listPurchases(purchaseDeps(db), actor, filter),
    listSuppliers(purchaseDeps(db), actor),
    inventoryLookups(db).presentationOptions(),
  ]);
  const filtered = Object.values(filter).some(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <LiveFilterForm action={PURCHASES_PATH} className="flex flex-wrap items-center gap-2">
        <NativeSelect name="supplier" defaultValue={filter.supplierId ?? ""} aria-label="Proveedor">
          <NativeSelectOption value="">Todos los proveedores</NativeSelectOption>
          {suppliers.map((supplier) => (
            <NativeSelectOption key={supplier.id} value={supplier.id}>
              {supplier.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect name="product" defaultValue={filter.presentationId ?? ""} aria-label="Producto">
          <NativeSelectOption value="">Todos los productos</NativeSelectOption>
          {presentations.map((presentation) => (
            <NativeSelectOption key={presentation.id} value={presentation.id}>
              {presentation.code} · {stockPresentationLabel(presentation)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <input
          type="date"
          name="from"
          defaultValue={filter.from ?? ""}
          aria-label="Desde"
          className="h-9 rounded-lg border bg-background px-3 text-sm"
        />
        <input
          type="date"
          name="to"
          defaultValue={filter.to ?? ""}
          aria-label="Hasta"
          className="h-9 rounded-lg border bg-background px-3 text-sm"
        />
      </LiveFilterForm>
      {purchases.length === 0 ? (
        <EmptyState
          icon={<ShoppingCartIcon />}
          title={filtered ? "Sin resultados" : "Todavía no hay compras"}
        >
          {filtered
            ? "Prueba con otro proveedor, producto o período."
            : "Cada compra hace entrar su producto a un almacén."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Fecha</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Almacén</TableHead>
                  <TableHead>Pago</TableHead>
                  <TableHead className="text-right">Total US$</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Abrir</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchases.map((purchase) => (
                  <TableRow key={purchase.id} className="group relative">
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(purchase.purchaseDate)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={purchasePath(purchase.id)}
                        className="font-medium group-hover:text-primary after:absolute after:inset-0"
                      >
                        {purchase.supplier.name}
                      </Link>
                      {purchase.invoiceNumber && (
                        <span className="block text-xs text-muted-foreground">
                          Fact. {purchase.invoiceNumber}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{purchase.warehouse.name}</TableCell>
                    <TableCell>{purchase.terms === "cash" ? "Contado" : "Crédito"}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(purchase.total)}
                    </TableCell>
                    <TableCell>
                      {purchase.status === "voided" ? (
                        <Badge variant="destructive">Anulada</Badge>
                      ) : (
                        <Badge variant="success">Vigente</Badge>
                      )}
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
          <CardList label="Compras">
            {purchases.map((purchase) => (
              <CardListItem key={purchase.id} className="relative gap-1">
                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={purchasePath(purchase.id)}
                    className="min-w-0 truncate font-medium after:absolute after:inset-0"
                  >
                    {purchase.supplier.name}
                  </Link>
                  <span className="shrink-0 font-medium tabular-nums">US$ {formatMoney(purchase.total)}</span>
                </div>
                <CardField label="Fecha">{formatDate(purchase.purchaseDate)}</CardField>
                <CardField label="Almacén">{purchase.warehouse.name}</CardField>
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
    </div>
  );
}

export function PurchasesTableSkeleton() {
  return (
    <Loading label="Cargando compras">
      <FiltersSkeleton selects={2} search={false} />
      <TableSkeleton
        rows={5}
        columns={[
          { shape: "short", className: "w-28" },
          { shape: "stacked" },
          { shape: "short" },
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

export async function NewPurchase() {
  const actor = await requireActor();
  const db = getDb();
  const deps = purchaseDeps(db);
  const today = todayInBolivia();
  const [suppliers, warehouses, presentations, rate] = await Promise.all([
    listSuppliers(deps, actor),
    deps.warehouses.list(),
    inventoryLookups(db).presentationOptions(),
    // The rate in force, as notes and payments suggest it (D36); typed by hand without permission to read it.
    currentRate({ rates: drizzleDailyRateRepository(db) }, actor, today).catch(() => null),
  ]);
  return (
    <PurchaseForm
      suppliers={suppliers.filter((supplier) => supplier.isActive).map(({ id, name }) => ({ id, name }))}
      warehouses={warehouses.filter((warehouse) => warehouse.isActive).map(({ id, name }) => ({ id, name }))}
      presentations={presentations}
      today={today}
      currentRate={rate ? trimDecimalZeros(rate.rate) : ""}
    />
  );
}

export async function PurchaseDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const purchase = await getPurchase(purchaseDeps(getDb()), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">{purchase.supplier.name}</h2>
          {purchase.status === "voided" ? (
            <Badge variant="destructive">Anulada</Badge>
          ) : (
            <Badge variant="success">Vigente</Badge>
          )}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          {[
            ["Fecha", formatDate(purchase.purchaseDate)],
            ["Entró a", purchase.warehouse.name],
            ["Pago", purchase.terms === "cash" ? "Contado" : "Crédito"],
            ["Tipo de cambio", `${formatRate(purchase.exchangeRate)} Bs por US$`],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
              <dd className="mt-1 font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">
          Registró {purchase.createdByName ?? "—"}.
          {purchase.invoiceNumber && ` Factura ${purchase.invoiceNumber}.`}
          {purchase.voided && ` Anulada: ${purchase.voided.reason}.`}
          {purchase.observations && ` Obs.: ${purchase.observations}`}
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
                <TableHead className="text-right">Precio US$</TableHead>
                <TableHead className="text-right">Total US$</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchase.lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="font-medium">{stockPresentationLabel(line.presentation)}</TableCell>
                  <TableCell className="tabular-nums">
                    {line.lot.code}
                    {line.lot.expiresOn && (
                      <span className="block text-xs text-muted-foreground">
                        vence {formatDate(line.lot.expiresOn)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {stockQuantityLabel(line.presentation, line.quantity)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(line.unitPrice)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(line.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </WideOnly>
        <CardList label="Productos">
          {purchase.lines.map((line) => (
            <CardListItem key={line.id} className="gap-1">
              <span className="font-medium">{stockPresentationLabel(line.presentation)}</span>
              <CardField label="Lote">{line.lot.code}</CardField>
              <CardField label="Cantidad">{stockQuantityLabel(line.presentation, line.quantity)}</CardField>
              <CardField label="Total US$">{formatMoney(line.total)}</CardField>
            </CardListItem>
          ))}
        </CardList>
        <p className="self-end text-sm">
          <span className="text-muted-foreground">Total US$</span>{" "}
          <span className="ml-2 text-base font-semibold tabular-nums">{formatMoney(purchase.total)}</span>
        </p>
      </section>

      {purchase.status === "confirmed" && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-semibold">Anular</h3>
          <p className="text-sm text-muted-foreground">
            Su producto sale del almacén. No se puede si ya salió parte de lo comprado.
          </p>
          <VoidPurchaseForm purchaseId={purchase.id} />
        </section>
      )}
    </div>
  );
}

export function PurchaseDetailSkeleton() {
  return (
    <Loading label="Cargando compra" className="max-w-4xl gap-6">
      <Skeleton className="h-28 w-full rounded-xl" />
      <FormSectionSkeleton>
        <Skeleton className="h-9 w-full rounded-lg" />
      </FormSectionSkeleton>
    </Loading>
  );
}
