import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PURCHASES_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { NewPurchase, PurchaseDetailSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Registrar compra" };

export default function NewPurchasePage() {
  return (
    <>
      <PageHeader back={{ href: PURCHASES_PATH, label: "Compras" }} title="Registrar compra" />
      <Suspense fallback={<PurchaseDetailSkeleton />}>
        <RequirePermission permission="purchases.manage">
          <NewPurchase />
        </RequirePermission>
      </Suspense>
    </>
  );
}
