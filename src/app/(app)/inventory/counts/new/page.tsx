import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { CountDetailSkeleton, NewCount } from "@/modules/inventory/presentation/count-pages";
import { COUNTS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Abrir conteo" };

export default function NewCountPage() {
  return (
    <>
      <PageHeader back={{ href: COUNTS_PATH, label: "Conteos" }} title="Abrir conteo" />
      <FreshForm>
        <Suspense fallback={<CountDetailSkeleton />}>
          <RequirePermission permission="inventory.manage">
            <NewCount />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
