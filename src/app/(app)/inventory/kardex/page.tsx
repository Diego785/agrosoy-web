import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { STOCK_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { KardexTable, KardexTableSkeleton } from "@/modules/inventory/presentation/stock-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Kárdex" };

export default function KardexPage({ searchParams }: PageProps<"/inventory/kardex">) {
  return (
    <>
      <PageHeader back={{ href: STOCK_PATH, label: "Stock" }} title="Kárdex" />
      <Suspense fallback={<KardexTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <KardexTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
