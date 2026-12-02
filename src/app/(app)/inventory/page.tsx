import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { BelowMinimumStock } from "@/modules/inventory/presentation/minimum-pages";
import {
  InTransitStock,
  InventoryStartCard,
  StockTable,
  StockTableSkeleton,
  TechnicianStock,
} from "@/modules/inventory/presentation/stock-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Stock" };

export default function StockPage({ searchParams }: PageProps<"/inventory">) {
  return (
    <>
      <PageHeader
        title="Stock"
        description="Lo que hay en cada almacén, lote por lote. Abre un producto para ver su kárdex."
      />
      <Suspense fallback={<StockTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <div className="flex flex-col gap-6">
            <InventoryStartCard />
            <BelowMinimumStock searchParams={searchParams} />
            <StockTable searchParams={searchParams} />
            <InTransitStock />
            <TechnicianStock />
          </div>
        </RequirePermission>
      </Suspense>
    </>
  );
}
