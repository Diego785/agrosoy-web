import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { photoRoute } from "@/modules/files/presentation/photo-route";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { paymentProofFile } from "../application/payment-proof";

export async function paymentProofResponse(request: Request, paymentId: string): Promise<Response> {
  const actor = await requireActor();
  return photoRoute(
    request,
    () => paymentProofFile({ files: drizzleFileStore(getDb()) }, actor, paymentId),
    "comprobante.jpg",
  );
}
