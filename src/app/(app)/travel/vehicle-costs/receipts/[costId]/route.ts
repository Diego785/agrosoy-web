import { vehicleCostReceiptResponse } from "@/modules/travel-allowances/presentation/vehicle-cost-receipt-route";

export async function GET(
  request: Request,
  { params }: RouteContext<"/travel/vehicle-costs/receipts/[costId]">,
) {
  return vehicleCostReceiptResponse(request, (await params).costId);
}
