import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductDetail, ProductDetailSkeleton } from "@/modules/catalog/presentation/catalog-pages";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Producto" };

export default function ProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <>
      <PageHeader back={{ href: "/products", label: "Productos" }} title="Producto" />
      <FreshForm>
        <Suspense fallback={<ProductDetailSkeleton />}>
          <RequirePermission permission="catalog.view">
            <ProductDetail params={params} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
