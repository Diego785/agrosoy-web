import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { listCampaigns } from "@/modules/campaigns/application/campaign-use-cases";
import { campaignOn, nextCampaign, previousCampaign } from "@/modules/campaigns/domain/campaign";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { listAllZones } from "@/modules/customers/application/customer-use-cases";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { can } from "@/shared/application/permissions";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import type { Actor } from "@/shared/application/actor";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { formatMoney } from "@/shared/presentation/format";
import {
  CalendarRangeIcon,
  ChevronRightIcon,
  CircleOffIcon,
  CopyIcon,
  InfoIcon,
  PackageIcon,
  TagsIcon,
} from "lucide-react";
import { EmptyState } from "@/shared/presentation/empty-state";
import { LiveFilterForm } from "@/shared/presentation/live-filter-form";
import { SearchInput } from "@/shared/presentation/search-input";
import {
  CardListSkeleton,
  FieldsSkeleton,
  FiltersSkeleton,
  ListFooterSkeleton,
  Loading,
  Skeleton,
  TableSkeleton,
} from "@/shared/presentation/skeletons";
import { ResetOnLeave } from "@/shared/presentation/reset-on-leave";
import { CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { ListPages, listHref, pageRows } from "@/shared/presentation/list-pages";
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
import { getProduct, nextPresentationCode, priceSheet, productsPage } from "../application/catalog-use-cases";
import { listProductLines, productLineOptions } from "../application/product-line-use-cases";
import { catalogDeps } from "./catalog-deps";
import { contentLabel, priceUnitLabel } from "./catalog-labels";
import { PRICES_PATH, PRODUCTS_PATH, productPath } from "./catalog-routes";
import { PriceSheetForm } from "./price-sheet-form";
import { LineMark, PresentationTags, presentationCount } from "./product-list-parts";
import {
  AddPresentationForm,
  EditProductForm,
  NewProductForm,
  PresentationStatusButton,
  ProductStatusButton,
} from "./product-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const formatPrice = (price: string | null | undefined) => (price ? formatMoney(price) : "—");

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export async function ProductsTable({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const text = first(params.q)?.trim() ?? "";
  const line = first(params.line) ?? "";
  const status = first(params.status) === "inactive" ? "inactive" : "active";
  const db = getDb();
  const [list, prices, lines] = await Promise.all([
    productsPage(catalogDeps(db), actor, {
      text,
      line: line || undefined,
      status,
      page: first(params.page),
      pages: first(params.pages),
    }),
    currentGeneralPrices(actor),
    listProductLines(catalogDeps(db), actor),
  ]);
  const products = list.items;
  const filters = { q: text, line, status: status === "inactive" ? status : undefined };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LiveFilterForm action={PRODUCTS_PATH} className="flex flex-1 flex-wrap items-center gap-2">
          <SearchInput
            name="q"
            defaultValue={text}
            placeholder="Nombre o código"
            aria-label="Buscar producto"
          />
          <NativeSelect name="line" defaultValue={line} aria-label="Línea">
            <NativeSelectOption value="">Todas las líneas</NativeSelectOption>
            {lines.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.isActive ? option.name : `${option.name} (desactivada)`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect name="status" defaultValue={status} aria-label="Estado">
            <NativeSelectOption value="active">Activos</NativeSelectOption>
            <NativeSelectOption value="inactive">Desactivados</NativeSelectOption>
          </NativeSelect>
        </LiveFilterForm>
        {prices && (
          <Link
            href={PRICES_PATH}
            className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-xs hover:border-primary/40 hover:text-foreground"
          >
            <TagsIcon className="size-3.5 text-highlight" aria-hidden />
            Precios generales de <span className="font-medium text-foreground">{prices.label}</span> en US$
            <ChevronRightIcon className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
      {products.length === 0 ? (
        <EmptyState
          icon={<PackageIcon />}
          title={text || line ? "Ningún producto coincide" : "Sin productos"}
        >
          {text || line
            ? "Prueba con otro nombre o código, o quita el filtro de línea."
            : status === "inactive"
              ? "No hay productos desactivados."
              : "Crea el primero o importa la lista de productos."}
        </EmptyState>
      ) : (
        <>
          <WideOnly>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[34%]">Producto</TableHead>
                  <TableHead>
                    {prices ? `Presentaciones y precios de ${prices.label}` : "Presentaciones"}
                  </TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">Abrir</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows(list).map((product) => (
                  <TableRow key={product.id} className="group relative">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <LineMark line={product.line} />
                        <div className="min-w-0">
                          {/* The link covers the row, so the whole row opens the product. */}
                          <Link
                            href={productPath(product.id)}
                            className="block truncate font-medium group-hover:text-primary after:absolute after:inset-0"
                          >
                            {product.name}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">
                            {product.line.name} · {presentationCount(product.presentations)}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <PresentationTags
                        presentations={product.presentations}
                        prices={prices?.byPresentation}
                        href={productPath(product.id)}
                      />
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
          <CardList label="Productos">
            {products.map((product) => (
              <CardListItem key={product.id} className="relative gap-3">
                <div className="flex items-center gap-3">
                  <LineMark line={product.line} />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={productPath(product.id)}
                      className="block truncate font-medium after:absolute after:inset-0"
                    >
                      {product.name}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      {product.line.name} · {presentationCount(product.presentations)}
                    </p>
                  </div>
                  <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
                </div>
                <PresentationTags
                  presentations={product.presentations}
                  prices={prices?.byPresentation}
                  href={productPath(product.id)}
                />
              </CardListItem>
            ))}
          </CardList>
        </>
      )}
      <ListPages
        list={list}
        href={(paging) => listHref(PRODUCTS_PATH, filters, paging)}
        noun={["producto", "productos"]}
      />
    </div>
  );
}

/** The products list while it loads, laid out like `ProductsTable`. */
export function ProductsTableSkeleton() {
  return (
    <Loading label="Cargando productos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FiltersSkeleton selects={2} />
        <Skeleton className="h-8 w-64 rounded-full" />
      </div>
      <TableSkeleton
        columns={[
          { shape: "icon", className: "w-[34%]" },
          { shape: "tags" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton leading="icon" lines={1} tags />
      <ListFooterSkeleton />
    </Loading>
  );
}

/**
 * The general reference prices of the campaign running today (or the latest one), shown in the
 * products list. Zone prices stay on the prices page.
 */
async function currentGeneralPrices(actor: Actor) {
  const db = getDb();
  const campaigns = await listCampaigns({ campaigns: drizzleCampaignRepository(db) }, actor);
  const campaign = campaignOn(campaigns, todayInBolivia()) ?? campaigns[0];
  if (!campaign) return undefined;
  const sheet = await priceSheet(catalogDeps(db), actor, { campaignId: campaign.id });
  return {
    label: campaignLabel(campaign),
    byPresentation: new Map(sheet.flatMap((row) => (row.price ? [[row.presentation.id, row.price]] : []))),
  };
}

/** The new product form, proposing the first free code. */
export async function NewProduct() {
  const actor = await requireActor();
  const deps = catalogDeps(getDb());
  const [nextCode, lines] = await Promise.all([
    nextPresentationCode(deps, actor),
    productLineOptions(deps, actor),
  ]);
  return <NewProductForm nextCode={nextCode} lines={lines} />;
}

/** The new product form while it loads, laid out like `NewProductForm` with one presentation. */
export function NewProductSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <div
        aria-hidden
        className="flex max-w-3xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
      >
        <div className="flex flex-col gap-4 p-5">
          <Skeleton className="my-0.5 h-4 w-28" />
          <NameAndLineSkeleton />
        </div>
        <div className="flex flex-col p-5">
          <Skeleton className="mt-0.5 mb-4.5 h-4 w-28" />
          <div className="flex flex-col gap-3">
            <PresentationFieldsSkeleton />
            <Skeleton className="h-7 w-36 rounded-lg" />
          </div>
        </div>
        <div className="flex gap-3 bg-muted/30 px-5 py-4">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </Loading>
  );
}

/** The product field and the narrower line field, side by side as both product forms show them. */
function NameAndLineSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
      <FieldsSkeleton rows={[1]} />
      <FieldsSkeleton rows={[1]} />
    </div>
  );
}

/** Code, content, unit and price unit, as `PresentationFields` lines them up. */
function PresentationFieldsSkeleton({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Skeleton className="h-9 w-28 rounded-lg" />
      <Skeleton className="h-9 w-24 rounded-lg" />
      <Skeleton className="h-9 w-24 rounded-lg" />
      <Skeleton className="h-9 w-40 rounded-lg" />
      {children}
    </div>
  );
}

export async function ProductDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const deps = catalogDeps(getDb());
  const product = await getProduct(deps, actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const canEdit = can(actor, "catalog.manage");
  const [nextCode, lines] = canEdit
    ? await Promise.all([nextPresentationCode(deps, actor), productLineOptions(deps, actor, product.line.id)])
    : ["", []];

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="rounded-xl border bg-card shadow-xs">
        <header className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="flex min-w-0 items-center gap-4">
            <LineMark line={product.line} className="size-12 rounded-xl [&>svg]:size-6" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight">{product.name}</h2>
                {product.isActive ? (
                  <Badge variant="success">Activo</Badge>
                ) : (
                  <Badge variant="destructive">Desactivado</Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {product.line.name} · {presentationCount(product.presentations)}
              </p>
            </div>
          </div>
          {canEdit && <ProductStatusButton product={product} />}
        </header>
        {!product.isActive && (
          <p className="flex items-center gap-2 border-t bg-destructive/5 px-5 py-3 text-sm">
            <CircleOffIcon className="size-4 shrink-0 text-destructive" aria-hidden />
            No se ofrece en nuevas boletas ni en los precios.
          </p>
        )}
        {canEdit && (
          <div className="border-t p-5">
            {/* Keyed by what it shows, so a change made elsewhere (an import) replaces stale values. */}
            <EditProductForm key={`${product.name}|${product.line.id}`} product={product} lines={lines} />
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <header className="flex items-center gap-2 border-b px-5 py-3.5">
          <h3 className="text-sm font-semibold">Presentaciones</h3>
          {product.presentations.length > 0 && (
            <Badge variant="neutral">{product.presentations.length}</Badge>
          )}
        </header>
        {product.presentations.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Sin presentaciones.</p>
        ) : (
          <ul className="divide-y">
            {product.presentations.map((presentation) => (
              <li
                key={presentation.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm"
              >
                <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">
                  {presentation.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={presentation.isActive ? "font-medium" : "font-medium text-muted-foreground"}
                  >
                    {contentLabel(presentation)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Precio por {priceUnitLabel(presentation)}
                  </span>
                </span>
                {presentation.isActive ? (
                  <Badge variant="success">Activa</Badge>
                ) : (
                  <Badge variant="destructive">Desactivada</Badge>
                )}
                {canEdit && <PresentationStatusButton productId={product.id} presentation={presentation} />}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <div className="border-t bg-muted/30 px-5 py-4">
            <AddPresentationForm key={nextCode} productId={product.id} nextCode={nextCode} />
          </div>
        )}
      </section>
    </div>
  );
}

/** A product's page while it loads, laid out like `ProductDetail` for who may edit it. */
export function ProductDetailSkeleton() {
  return (
    <Loading label="Cargando producto" className="max-w-4xl gap-6">
      <div aria-hidden className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="flex min-w-0 items-center gap-4">
            <Skeleton className="size-12 shrink-0 rounded-xl" />
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <Skeleton className="my-0.5 h-6 w-56 max-w-[50vw]" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
              <Skeleton className="mt-1.5 h-4 w-40" />
            </div>
          </div>
          <Skeleton className="h-7 w-24 rounded-lg" />
        </div>
        <div className="border-t p-5">
          <div className="flex max-w-3xl flex-col gap-4">
            <Skeleton className="my-0.5 h-4 w-28" />
            <NameAndLineSkeleton />
            <Skeleton className="h-9 w-48 rounded-lg" />
          </div>
        </div>
      </div>

      <div aria-hidden className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div className="flex items-center gap-2 border-b px-5 py-3.5">
          <Skeleton className="my-0.5 h-4 w-28" />
          <Skeleton className="h-5 w-7 rounded-full" />
        </div>
        <ul className="divide-y">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <span className="w-12 shrink-0">
                <Skeleton className="h-3 w-10" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-32" />
              </span>
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-7 w-24 rounded-lg" />
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 border-t bg-muted/30 px-5 py-4">
          <Skeleton className="my-0.5 h-4 w-40" />
          <PresentationFieldsSkeleton>
            <Skeleton className="h-9 w-28 rounded-lg" />
          </PresentationFieldsSkeleton>
        </div>
      </div>
    </Loading>
  );
}

/** Reference prices for a campaign and a zone ("" = general price), chosen in the URL. */
export async function PriceSheet({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const actor = await requireActor();
  const db = getDb();
  const [campaigns, zones] = await Promise.all([
    listCampaigns({ campaigns: drizzleCampaignRepository(db) }, actor),
    listAllZones({ zones: drizzleZoneRepository(db) }, actor),
  ]);
  if (campaigns.length === 0) {
    return (
      <EmptyState icon={<CalendarRangeIcon />} title="Primero crea una campaña">
        Los precios son de cada campaña.
      </EmptyState>
    );
  }

  const requested = campaigns.find((campaign) => campaign.id === first(params.campaign));
  const campaign = requested ?? campaignOn(campaigns, todayInBolivia()) ?? campaigns[0]!;
  const zoneId = zones.some((zone) => zone.id === first(params.zone)) ? (first(params.zone) ?? "") : "";
  const deps = catalogDeps(db);
  const canEdit = can(actor, "catalog.manage");
  const previous = previousCampaign(campaigns, campaign);
  const next = nextCampaign(campaigns, campaign);
  const wanted = first(params.copyFrom);
  const [sheet, general, previousSheet, nextSheet] = await Promise.all([
    priceSheet(deps, actor, { campaignId: campaign.id, zoneId }),
    zoneId ? priceSheet(deps, actor, { campaignId: campaign.id }) : Promise.resolve([]),
    canEdit && previous && wanted === previous.id
      ? priceSheet(deps, actor, { campaignId: previous.id, zoneId })
      : Promise.resolve([]),
    canEdit && next ? priceSheet(deps, actor, { campaignId: next.id, zoneId }) : Promise.resolve([]),
  ]);
  // Prices carry over from the campaign before. The one after is offered only to a sheet without a
  // single price while it has some, as staging's winter 2026 was after summer got its prices.
  const offerNext = sheet.every((row) => !row.price) && nextSheet.some((row) => row.price);
  const sources = [previous, offerNext ? next : undefined].filter((source) => source !== undefined);
  const copyFrom = canEdit ? sources.find((source) => source.id === wanted) : undefined;
  const copied = !copyFrom ? [] : copyFrom === next ? nextSheet : previousSheet;
  const generalByPresentation = new Map(general.map((row) => [row.presentation.id, row.price]));
  // Copied prices only fill the empty ones; nothing is saved until "Guardar precios".
  const copiedByPresentation = new Map(copied.map((row) => [row.presentation.id, row.price]));
  const filled = sheet.filter((row) => !row.price && copiedByPresentation.get(row.presentation.id)).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ResetOnLeave key={`${campaign.id}|${zoneId}`}>
          <form action={PRICES_PATH} className="flex flex-wrap items-center gap-2">
            <NativeSelect name="campaign" defaultValue={campaign.id} aria-label="Campaña">
              {campaigns.map((option) => (
                <NativeSelectOption key={option.id} value={option.id}>
                  {campaignLabel(option)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect name="zone" defaultValue={zoneId} aria-label="Zona">
              <NativeSelectOption value="">Precio general (todas las zonas)</NativeSelectOption>
              {zones.map((zone) => (
                <NativeSelectOption key={zone.id} value={zone.id}>
                  {zone.isActive ? zone.name : `${zone.name} (desactivada)`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <button type="submit" className={buttonVariants({ variant: "outline" })}>
              Ver
            </button>
          </form>
        </ResetOnLeave>
        {canEdit && sources.length > 0 && sheet.length > 0 && !copyFrom && (
          <div className="flex flex-wrap gap-2">
            {sources.map((source) => (
              <Link
                key={source.id}
                href={`${PRICES_PATH}?${new URLSearchParams({ campaign: campaign.id, zone: zoneId, copyFrom: source.id })}`}
                className={buttonVariants({ variant: "outline" })}
              >
                <CopyIcon aria-hidden />
                Copiar precios de {campaignLabel(source)}
              </Link>
            ))}
          </div>
        )}
      </div>
      {zoneId && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <InfoIcon className="size-4 shrink-0" aria-hidden />
          Deja vacío el precio de la zona para usar el general (se muestra en gris).
        </p>
      )}
      {copyFrom && (
        <p className="rounded-xl border border-info/25 bg-info/5 px-4 py-3 text-sm">
          {filled === 0
            ? `${campaignLabel(copyFrom)} no tiene precios para los productos que aquí están vacíos.`
            : `Se completaron ${filled === 1 ? "1 precio" : `${filled} precios`} con los de ${campaignLabel(copyFrom)}. Revísalos y guarda; los que ya tenían precio no cambiaron.`}{" "}
          <Link
            href={`${PRICES_PATH}?${new URLSearchParams({ campaign: campaign.id, zone: zoneId })}`}
            className="font-medium text-primary hover:underline"
          >
            Descartar
          </Link>
        </p>
      )}
      {sheet.length === 0 ? (
        <EmptyState icon={<PackageIcon />} title="Todavía no hay productos." />
      ) : canEdit ? (
        <PriceSheetForm
          // The saved prices are part of the key: after an import or a save elsewhere, the sheet
          // starts again from what is stored instead of keeping what it showed before.
          key={`${campaign.id}:${zoneId}:${copyFrom?.id ?? ""}:${sheet.map((row) => row.price ?? "").join(",")}`}
          campaignId={campaign.id}
          zoneId={zoneId}
          rows={sheet.map((row) => ({
            presentationId: row.presentation.id,
            code: row.presentation.code,
            productName: row.product.name,
            lineName: row.product.line.name,
            content: row.presentation.content,
            unit: row.presentation.unit,
            saleUnit: row.presentation.saleUnit,
            price: row.price ?? copiedByPresentation.get(row.presentation.id) ?? "",
            generalPrice: generalByPresentation.get(row.presentation.id) ?? null,
          }))}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Código</TableHead>
              <TableHead>Producto</TableHead>
              <TableHead>Presentación</TableHead>
              <TableHead className="text-right">Precio US$</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sheet.map((row) => (
              <TableRow key={row.presentation.id}>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {row.presentation.code}
                </TableCell>
                <TableCell className="font-medium">{row.product.name}</TableCell>
                <TableCell className="text-muted-foreground">{contentLabel(row.presentation)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatPrice(row.price ?? generalByPresentation.get(row.presentation.id))}{" "}
                  <span className="text-xs text-muted-foreground">
                    por {priceUnitLabel(row.presentation)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/**
 * The price sheet while it loads, laid out like `PriceSheet` for who may edit it: the campaign and
 * zone selects, the copy button, the sheet with its price fields and the save button.
 */
export function PriceSheetSkeleton() {
  return (
    <Loading label="Cargando precios">
      <div aria-hidden className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="h-9 w-64 rounded-lg" />
          <Skeleton className="h-9 w-12 rounded-lg" />
        </div>
        <Skeleton className="h-9 w-56 rounded-lg" />
      </div>
      {/* "block": unlike the lists, the sheet stays a table on phones. */}
      <TableSkeleton
        className="block"
        columns={[
          { shape: "code", className: "w-16" },
          { shape: "text" },
          { shape: "short" },
          { shape: "short" },
          { shape: "input", className: "w-48" },
        ]}
      />
      <Skeleton className="h-9 w-40 self-start rounded-lg" />
    </Loading>
  );
}
