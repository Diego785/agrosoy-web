import { ChartColumnIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { reportPath } from "@/modules/reporting/presentation/report-routes";
import {
  ExpenseReportsTable,
  ExpenseReportsTableSkeleton,
} from "@/modules/travel-allowances/presentation/expense-report-pages";
import { NEW_EXPENSE_REPORT_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Viáticos" };

export default function ExpenseReportsPage({ searchParams }: PageProps<"/travel">) {
  return (
    <>
      <PageHeader
        title="Viáticos"
        description="El informe semanal de cada técnico: sus gastos con factura, lo adelantado y lo que se reembolsa."
        actions={
          <Suspense>
            <div className="flex flex-wrap gap-2">
              <RequirePermission permission="reports.view" fallback={null}>
                <Link
                  href={reportPath("travel-allowances")}
                  className={buttonVariants({ variant: "outline" })}
                >
                  <ChartColumnIcon aria-hidden />
                  Resumen por mes
                </Link>
              </RequirePermission>
              <RequirePermission permission="travel.report" fallback={null}>
                <Link href={NEW_EXPENSE_REPORT_PATH} className={buttonVariants()}>
                  <PlusIcon aria-hidden />
                  Nuevo informe
                </Link>
              </RequirePermission>
            </div>
          </Suspense>
        }
      />
      <Suspense fallback={<ExpenseReportsTableSkeleton />}>
        <RequirePermission permission={["travel.report", "travel.manage"]}>
          <ExpenseReportsTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
