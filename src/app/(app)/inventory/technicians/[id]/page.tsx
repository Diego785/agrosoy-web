import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { STOCK_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { TechnicianHoldings, TechnicianHoldingsSkeleton } from "@/modules/inventory/presentation/stock-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Producto en manos del técnico" };

export default function TechnicianStockPage({ params }: PageProps<"/inventory/technicians/[id]">) {
  return (
    <>
      <PageHeader back={{ href: STOCK_PATH, label: "Stock" }} title="Producto en manos del técnico" />
      <Suspense fallback={<TechnicianHoldingsSkeleton />}>
        <RequirePermission permission="inventory.view">
          <TechnicianHoldings params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
