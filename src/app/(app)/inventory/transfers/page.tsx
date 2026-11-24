import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NEW_TRANSFER_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { TransfersTable, TransfersTableSkeleton } from "@/modules/inventory/presentation/transfer-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Traspasos entre almacenes" };

export default function TransfersPage({ searchParams }: PageProps<"/inventory/transfers">) {
  return (
    <>
      <PageHeader
        title="Traspasos entre almacenes"
        description="Producto que va de un almacén a otro: sale al enviarlo y entra cuando el destino lo recibe."
        actions={
          <Suspense>
            <RequirePermission permission="inventory.view" fallback={null}>
              <Link href={NEW_TRANSFER_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Nuevo traspaso
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<TransfersTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <TransfersTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
