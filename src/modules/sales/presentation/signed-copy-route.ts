import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { photoRoute } from "@/modules/files/presentation/photo-route";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { signedCopyFile } from "../application/note-signed-copy";

export async function signedCopyResponse(request: Request, noteId: string): Promise<Response> {
  const actor = await requireActor();
  return photoRoute(
    request,
    () => signedCopyFile({ files: drizzleFileStore(getDb()) }, actor, noteId),
    "copia-firmada.jpg",
  );
}
