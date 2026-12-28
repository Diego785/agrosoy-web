import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  EditExpense,
  EditExpenseSkeleton,
} from "@/modules/travel-allowances/presentation/expense-report-pages";
import { EXPENSE_REPORTS_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Editar gasto" };

export default function EditExpensePage({ params }: PageProps<"/travel/[id]/expenses/[expenseId]">) {
  return (
    <>
      <PageHeader back={{ href: EXPENSE_REPORTS_PATH, label: "Viáticos" }} title="Editar gasto" />
      <FreshForm>
        <Suspense fallback={<EditExpenseSkeleton />}>
          <RequirePermission permission={["travel.report", "travel.manage"]}>
            <EditExpense params={params} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
