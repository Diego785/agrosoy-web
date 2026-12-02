import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { SUPPLIERS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { SupplierForm } from "@/modules/inventory/presentation/purchase-forms";
import { SupplierFormSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Agregar proveedor" };

export default function NewSupplierPage() {
  return (
    <>
      <PageHeader back={{ href: SUPPLIERS_PATH, label: "Proveedores" }} title="Agregar proveedor" />
      <FreshForm>
        <Suspense fallback={<SupplierFormSkeleton />}>
          <RequirePermission permission="purchases.manage">
            <SupplierForm />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
