import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { photoRoute } from "@/modules/files/presentation/photo-route";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { expenseReceiptFile } from "../application/expense-receipt";
import { drizzleExpenseReportRepository } from "../infrastructure/drizzle-expense-report-repository";

export async function expenseReceiptResponse(request: Request, expenseId: string): Promise<Response> {
  const actor = await requireActor();
  const db = getDb();
  return photoRoute(
    request,
    () =>
      expenseReceiptFile(
        { reports: drizzleExpenseReportRepository(db), files: drizzleFileStore(db) },
        actor,
        expenseId,
        new URL(request.url).searchParams.get("side") ?? undefined,
      ),
    "factura.jpg",
  );
}
