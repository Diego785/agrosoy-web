import { PlusIcon, TagsIcon, UploadIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductsTable, ProductsTableSkeleton } from "@/modules/catalog/presentation/catalog-pages";
import {
  IMPORT_PRODUCTS_PATH,
  NEW_PRODUCT_PATH,
  PRODUCT_LINES_PATH,
} from "@/modules/catalog/presentation/catalog-routes";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Productos" };

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <>
      <PageHeader
        title="Productos"
        description="Catálogo con sus presentaciones y la línea de cada producto."
        actions={
          <Suspense>
            <div className="flex flex-wrap gap-2">
              <RequirePermission permission="catalog.manage" fallback={null}>
                <Link href={PRODUCT_LINES_PATH} className={buttonVariants({ variant: "outline" })}>
                  <TagsIcon aria-hidden />
                  Líneas
                </Link>
                <Link href={IMPORT_PRODUCTS_PATH} className={buttonVariants({ variant: "outline" })}>
                  <UploadIcon aria-hidden />
                  Importar lista
                </Link>
                <Link href={NEW_PRODUCT_PATH} className={buttonVariants()}>
                  <PlusIcon aria-hidden />
                  Crear producto
                </Link>
              </RequirePermission>
            </div>
          </Suspense>
        }
      />
      <Suspense fallback={<ProductsTableSkeleton />}>
        <RequirePermission permission="catalog.view">
          <ProductsTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
