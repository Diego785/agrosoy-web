import { memorialPhotoResponse } from "@/modules/legal-collection/presentation/memorial-photo-route";

export async function GET(request: Request, { params }: RouteContext<"/payments/legal/[id]/memorial">) {
  return memorialPhotoResponse(request, (await params).id);
}
