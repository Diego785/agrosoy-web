import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { ReportScreen, ReportScreenSkeleton } from "@/modules/reporting/presentation/report-pages";

export const metadata: Metadata = { title: "Reporte" };

export default function ReportPage({ params, searchParams }: PageProps<"/reports/[slug]">) {
  return (
    <Suspense fallback={<ReportScreenSkeleton />}>
      <RequirePermission permission="reports.view">
        <ReportScreen params={params} searchParams={searchParams} />
      </RequirePermission>
    </Suspense>
  );
}
