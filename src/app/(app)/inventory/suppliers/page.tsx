import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NEW_SUPPLIER_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { SuppliersTable, SuppliersTableSkeleton } from "@/modules/inventory/presentation/purchase-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Proveedores" };

export default function SuppliersPage() {
  return (
    <>
      <PageHeader
        title="Proveedores"
        description="A quién se le compra el producto."
        actions={
          <Suspense>
            <RequirePermission permission="purchases.manage" fallback={null}>
              <Link href={NEW_SUPPLIER_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Agregar proveedor
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<SuppliersTableSkeleton />}>
        <RequirePermission permission="purchases.manage">
          <SuppliersTable />
        </RequirePermission>
      </Suspense>
    </>
  );
}
