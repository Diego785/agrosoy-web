import { paymentProofResponse } from "@/modules/collections/presentation/payment-proof-route";

export async function GET(request: Request, { params }: RouteContext<"/payments/[id]/proof">) {
  return paymentProofResponse(request, (await params).id);
}
