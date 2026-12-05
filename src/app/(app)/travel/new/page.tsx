import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  NewExpenseReport,
  NewExpenseReportSkeleton,
} from "@/modules/travel-allowances/presentation/expense-report-pages";
import { EXPENSE_REPORTS_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Nuevo informe de viáticos" };

export default function NewExpenseReportPage() {
  return (
    <>
      <PageHeader
        back={{ href: EXPENSE_REPORTS_PATH, label: "Viáticos" }}
        title="Nuevo informe de viáticos"
      />
      <FreshForm>
        <Suspense fallback={<NewExpenseReportSkeleton />}>
          <RequirePermission permission="travel.report">
            <NewExpenseReport />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
