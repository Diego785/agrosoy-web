import type { NextRequest } from "next/server";
import { reportFileResponse } from "@/modules/reporting/presentation/report-files";

export async function GET(request: NextRequest, { params }: RouteContext<"/reports/[slug]/excel">) {
  return reportFileResponse((await params).slug, "excel", request.nextUrl.searchParams);
}
