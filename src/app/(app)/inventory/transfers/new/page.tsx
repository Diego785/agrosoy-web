import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { TRANSFERS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { NewTransfer, TransferDetailSkeleton } from "@/modules/inventory/presentation/transfer-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Nuevo traspaso" };

export default function NewTransferPage() {
  return (
    <>
      <PageHeader
        back={{ href: TRANSFERS_PATH, label: "Traspasos" }}
        title="Nuevo traspaso entre almacenes"
      />
      <FreshForm>
        <Suspense fallback={<TransferDetailSkeleton />}>
          <RequirePermission permission="inventory.view">
            <NewTransfer />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
