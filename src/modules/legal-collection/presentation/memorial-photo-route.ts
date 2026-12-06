import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { photoRoute } from "@/modules/files/presentation/photo-route";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { memorialPhotoFile } from "../application/memorial-photo";

export async function memorialPhotoResponse(request: Request, caseId: string): Promise<Response> {
  const actor = await requireActor();
  return photoRoute(
    request,
    () => memorialPhotoFile({ files: drizzleFileStore(getDb()) }, actor, caseId),
    "memorial.jpg",
  );
}
