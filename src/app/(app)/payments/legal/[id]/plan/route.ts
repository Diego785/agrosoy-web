import { paymentPlanPdfResponse } from "@/modules/legal-collection/presentation/payment-plan-pdf";

export async function GET(_request: Request, { params }: RouteContext<"/payments/legal/[id]/plan">) {
  return paymentPlanPdfResponse((await params).id);
}
