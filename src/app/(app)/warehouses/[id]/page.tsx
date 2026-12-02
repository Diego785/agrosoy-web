import type { Metadata } from "next";
import { Suspense } from "react";
import { WAREHOUSES_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { EditWarehouse, WarehouseFormSkeleton } from "@/modules/inventory/presentation/warehouse-pages";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Editar almacén" };

export default function EditWarehousePage({ params }: PageProps<"/warehouses/[id]">) {
  return (
    <>
      <PageHeader back={{ href: WAREHOUSES_PATH, label: "Almacenes" }} title="Editar almacén" />
      <FreshForm>
        <Suspense fallback={<WarehouseFormSkeleton />}>
          <RequirePermission permission="inventory.manage">
            <EditWarehouse params={params} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
