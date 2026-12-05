import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  ExpenseReportDetail,
  ExpenseReportDetailSkeleton,
} from "@/modules/travel-allowances/presentation/expense-report-pages";
import { EXPENSE_REPORTS_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Informe de viáticos" };

export default function ExpenseReportPage({ params }: PageProps<"/travel/[id]">) {
  return (
    <>
      <PageHeader back={{ href: EXPENSE_REPORTS_PATH, label: "Viáticos" }} title="Informe de viáticos" />
      <Suspense fallback={<ExpenseReportDetailSkeleton />}>
        <RequirePermission permission={["travel.report", "travel.manage"]}>
          <ExpenseReportDetail params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
