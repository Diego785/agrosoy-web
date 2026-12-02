import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  NewTransferButton,
  TransfersTable,
  TransfersTableSkeleton,
} from "@/modules/inventory/presentation/transfer-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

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
              <NewTransferButton />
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
