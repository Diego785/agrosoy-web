import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { TRANSFERS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { NewTransfer, TransferDetailSkeleton } from "@/modules/inventory/presentation/transfer-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Nuevo traspaso" };

export default function NewTransferPage() {
  return (
    <>
      <PageHeader
        back={{ href: TRANSFERS_PATH, label: "Traspasos" }}
        title="Nuevo traspaso entre almacenes"
      />
      <Suspense fallback={<TransferDetailSkeleton />}>
        <RequirePermission permission="inventory.view">
          <NewTransfer />
        </RequirePermission>
      </Suspense>
    </>
  );
}
