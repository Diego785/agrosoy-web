import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { CountsTable, CountsTableSkeleton } from "@/modules/inventory/presentation/count-pages";
import { NEW_COUNT_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Conteos" };

export default function CountsPage() {
  return (
    <>
      <PageHeader
        title="Conteos"
        description="Conteos físicos de cada almacén: el encargado cuenta y administración aprueba las diferencias."
        actions={
          <Suspense>
            <RequirePermission permission="inventory.manage" fallback={null}>
              <Link href={NEW_COUNT_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Abrir conteo
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<CountsTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <CountsTable />
        </RequirePermission>
      </Suspense>
    </>
  );
}
