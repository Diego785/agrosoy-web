import { expenseReportPdfResponse } from "@/modules/travel-allowances/presentation/expense-report-pdf";

export async function GET(_request: Request, { params }: RouteContext<"/travel/[id]/pdf">) {
  return expenseReportPdfResponse((await params).id);
}
