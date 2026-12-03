import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  MonthlyLimitsTable,
  MonthlyLimitsTableSkeleton,
} from "@/modules/travel-allowances/presentation/vehicle-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Límites mensuales" };

export default function MonthlyLimitsPage() {
  return (
    <>
      <PageHeader
        title="Límites mensuales"
        description="Lo que cada técnico puede gastar en viáticos por mes; Bs 4.800 si no se cambia."
      />
      <Suspense fallback={<MonthlyLimitsTableSkeleton />}>
        <RequirePermission permission="travel.manage">
          <MonthlyLimitsTable />
        </RequirePermission>
      </Suspense>
    </>
  );
}
