import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { WITHDRAWALS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import { NewWithdrawal, WithdrawalDetailSkeleton } from "@/modules/inventory/presentation/withdrawal-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Registrar retiro" };

export default function NewWithdrawalPage({ searchParams }: PageProps<"/inventory/withdrawals/new">) {
  return (
    <>
      <PageHeader back={{ href: WITHDRAWALS_PATH, label: "Retiros" }} title="Registrar retiro" />
      <FreshForm>
        <Suspense fallback={<WithdrawalDetailSkeleton />}>
          <RequirePermission permission="inventory.withdraw">
            <NewWithdrawal searchParams={searchParams} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
