import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { SUPPLIERS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { EditSupplier, SupplierFormSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Editar proveedor" };

export default function EditSupplierPage({ params }: PageProps<"/inventory/suppliers/[id]">) {
  return (
    <>
      <PageHeader back={{ href: SUPPLIERS_PATH, label: "Proveedores" }} title="Editar proveedor" />
      <Suspense fallback={<SupplierFormSkeleton />}>
        <RequirePermission permission="purchases.manage">
          <EditSupplier params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
