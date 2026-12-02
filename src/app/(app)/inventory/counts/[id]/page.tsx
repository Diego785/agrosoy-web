import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { CountDetail, CountDetailSkeleton } from "@/modules/inventory/presentation/count-pages";
import { COUNTS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Conteo" };

export default function CountPage({ params }: PageProps<"/inventory/counts/[id]">) {
  return (
    <>
      <PageHeader back={{ href: COUNTS_PATH, label: "Conteos" }} title="Conteo" />
      <Suspense fallback={<CountDetailSkeleton />}>
        <RequirePermission permission="inventory.view">
          <CountDetail params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
