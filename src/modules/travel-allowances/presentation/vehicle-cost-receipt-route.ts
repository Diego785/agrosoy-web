import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { photoRoute } from "@/modules/files/presentation/photo-route";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { vehicleCostReceiptFile } from "../application/vehicle-cost-use-cases";
import { drizzleVehicleCostRepository } from "../infrastructure/drizzle-vehicle-cost-repository";

export async function vehicleCostReceiptResponse(request: Request, costId: string): Promise<Response> {
  const actor = await requireActor();
  const db = getDb();
  return photoRoute(
    request,
    () =>
      vehicleCostReceiptFile(
        { costs: drizzleVehicleCostRepository(db), files: drizzleFileStore(db) },
        actor,
        costId,
        new URL(request.url).searchParams.get("side") ?? undefined,
      ),
    "factura.jpg",
  );
}
