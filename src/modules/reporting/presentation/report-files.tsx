import "server-only";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { loadCompanyProfile } from "@/shared/presentation/company-profile";
import { fileSlug } from "@/shared/presentation/format";
import { pdfResponse } from "@/shared/presentation/pdf";
import { canSeeReport, findReport } from "./report-catalog";
import { reportWorkbook } from "./report-excel";
import { ReportPdf } from "./report-pdf";
import { filterInput, runReport } from "./report-run";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** A report's Excel or PDF, with the filters of the screen it was asked from (D62). */
export async function reportFileResponse(
  slug: string,
  format: "excel" | "pdf",
  searchParams: URLSearchParams,
): Promise<Response> {
  const report = findReport(slug);
  if (!report) return new Response("No encontrado", { status: 404 });
  const actor = await requireActor();
  if (!canSeeReport(actor, report)) return new Response("Sin acceso", { status: 403 });

  const { result } = await runReport(report, actor, filterInput(searchParams));
  const title = `${report.number}. ${report.title}`;
  const fileName = `reporte-${report.number}-${fileSlug(report.title)}-${todayInBolivia()}`;
  if (format === "pdf") {
    return pdfResponse(
      <ReportPdf
        title={title}
        result={result}
        company={await loadCompanyProfile()}
        landscape={report.landscape}
      />,
      `${fileName}.pdf`,
    );
  }
  return new Response(new Uint8Array(await reportWorkbook(title, result)), {
    headers: {
      "Content-Type": XLSX,
      "Content-Disposition": `attachment; filename="${fileName}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
