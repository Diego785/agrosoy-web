import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PURCHASES_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { PurchaseDetail, PurchaseDetailSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Compra" };

export default function PurchasePage({ params }: PageProps<"/inventory/purchases/[id]">) {
  return (
    <>
      <PageHeader back={{ href: PURCHASES_PATH, label: "Compras" }} title="Compra" />
      <Suspense fallback={<PurchaseDetailSkeleton />}>
        <RequirePermission permission="purchases.manage">
          <PurchaseDetail params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
