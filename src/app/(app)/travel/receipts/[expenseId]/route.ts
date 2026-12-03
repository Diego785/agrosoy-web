import { expenseReceiptResponse } from "@/modules/travel-allowances/presentation/expense-receipt-route";

export async function GET(request: Request, { params }: RouteContext<"/travel/receipts/[expenseId]">) {
  return expenseReceiptResponse(request, (await params).expenseId);
}
