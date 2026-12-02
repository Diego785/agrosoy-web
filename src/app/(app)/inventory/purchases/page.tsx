import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NEW_PURCHASE_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { PurchasesTable, PurchasesTableSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Compras" };

export default function PurchasesPage({ searchParams }: PageProps<"/inventory/purchases">) {
  return (
    <>
      <PageHeader
        title="Compras"
        description="Lo que se compra a los proveedores, con su lote, precio y almacén. Filtra para comparar costos."
        actions={
          <Suspense>
            <RequirePermission permission="purchases.manage" fallback={null}>
              <Link href={NEW_PURCHASE_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Registrar compra
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<PurchasesTableSkeleton />}>
        <RequirePermission permission="purchases.manage">
          <PurchasesTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
