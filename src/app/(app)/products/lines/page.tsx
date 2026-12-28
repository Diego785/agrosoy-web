import type { Metadata } from "next";
import { Suspense } from "react";
import { PRODUCTS_PATH } from "@/modules/catalog/presentation/catalog-routes";
import {
  ProductLinesList,
  ProductLinesListSkeleton,
} from "@/modules/catalog/presentation/product-lines-list";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Líneas de productos" };

export default function ProductLinesPage() {
  return (
    <>
      <PageHeader
        back={{ href: PRODUCTS_PATH, label: "Productos" }}
        title="Líneas"
        description="Agrupan los productos en el catálogo, los precios y los reportes."
      />
      <Suspense fallback={<ProductLinesListSkeleton />}>
        <RequirePermission permission="catalog.manage">
          <ProductLinesList />
        </RequirePermission>
      </Suspense>
    </>
  );
}
