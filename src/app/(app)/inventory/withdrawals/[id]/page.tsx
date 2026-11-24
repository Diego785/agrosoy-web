import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { WITHDRAWALS_PATH } from "@/modules/inventory/presentation/inventory-routes";
import {
  WithdrawalDetail,
  WithdrawalDetailSkeleton,
} from "@/modules/inventory/presentation/withdrawal-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Retiro" };

export default function WithdrawalPage({ params }: PageProps<"/inventory/withdrawals/[id]">) {
  return (
    <>
      <PageHeader back={{ href: WITHDRAWALS_PATH, label: "Retiros" }} title="Retiro" />
      <Suspense fallback={<WithdrawalDetailSkeleton />}>
        <RequirePermission permission="inventory.view">
          <WithdrawalDetail params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
