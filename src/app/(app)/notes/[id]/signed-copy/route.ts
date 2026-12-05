import { signedCopyResponse } from "@/modules/sales/presentation/signed-copy-route";

export async function GET(request: Request, { params }: RouteContext<"/notes/[id]/signed-copy">) {
  return signedCopyResponse(request, (await params).id);
}
