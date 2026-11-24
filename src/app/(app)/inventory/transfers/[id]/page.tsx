import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { TRANSFERS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { TransferDetail, TransferDetailSkeleton } from "@/modules/inventory/presentation/transfer-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Traspaso entre almacenes" };

export default function TransferPage({ params }: PageProps<"/inventory/transfers/[id]">) {
  return (
    <>
      <PageHeader back={{ href: TRANSFERS_PATH, label: "Traspasos" }} title="Traspaso entre almacenes" />
      <Suspense fallback={<TransferDetailSkeleton />}>
        <RequirePermission permission="inventory.view">
          <TransferDetail params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
