import type { NextRequest } from "next/server";
import { reportFileResponse } from "@/modules/reporting/presentation/report-files";

export async function GET(request: NextRequest, { params }: RouteContext<"/reports/[slug]/pdf">) {
  return reportFileResponse((await params).slug, "pdf", request.nextUrl.searchParams);
}
