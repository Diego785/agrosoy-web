import { PackageMinusIcon, PackagePlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { newWithdrawalPath } from "@/modules/inventory/presentation/inventory-routes";
import {
  WithdrawalsTable,
  WithdrawalsTableSkeleton,
} from "@/modules/inventory/presentation/withdrawal-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Retiros" };

export default function WithdrawalsPage({ searchParams }: PageProps<"/inventory/withdrawals">) {
  return (
    <>
      <PageHeader
        title="Retiros"
        description="Producto que sale de un almacén sin boleta, a nombre de un técnico, y lo que vuelve sin venderse."
        actions={
          <Suspense>
            <RequirePermission permission="inventory.withdraw" fallback={null}>
              <div className="flex flex-wrap gap-2">
                <Link href={newWithdrawalPath("back")} className={buttonVariants({ variant: "outline" })}>
                  <PackagePlusIcon aria-hidden />
                  Devolver al almacén
                </Link>
                <Link href={newWithdrawalPath("out")} className={buttonVariants()}>
                  <PackageMinusIcon aria-hidden />
                  Registrar retiro
                </Link>
              </div>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<WithdrawalsTableSkeleton />}>
        <RequirePermission permission="inventory.view">
          <WithdrawalsTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
