import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NEW_WAREHOUSE_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { WarehousesTable, WarehousesTableSkeleton } from "@/modules/inventory/presentation/warehouse-pages";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Almacenes" };

export default function WarehousesPage() {
  return (
    <>
      <PageHeader
        title="Almacenes"
        description="Donde se guarda el producto, cada uno con su zona y su encargado."
        actions={
          <Suspense>
            <RequirePermission permission="inventory.manage" fallback={null}>
              <Link href={NEW_WAREHOUSE_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Crear almacén
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<WarehousesTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <WarehousesTable />
        </RequirePermission>
      </Suspense>
    </>
  );
}
