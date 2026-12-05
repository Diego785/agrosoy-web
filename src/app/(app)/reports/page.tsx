import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { ReportIndex, ReportIndexSkeleton } from "@/modules/reporting/presentation/report-pages";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Reportes" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reportes"
        description="Cada reporte con sus filtros, para ver en pantalla o bajar en Excel y PDF."
      />
      <Suspense fallback={<ReportIndexSkeleton />}>
        <RequirePermission permission="reports.view">
          <ReportIndex />
        </RequirePermission>
      </Suspense>
    </>
  );
}
