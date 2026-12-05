import "server-only";
import { isDomainError } from "@/shared/domain/domain-error";
import type { StoredFile } from "../application/file-ports";
import { photoResponse } from "./photo-response";

/**
 * Answers a photo's address with the file, or 404 when the document has none, the id is malformed
 * or the user may not see it: a photo never says whether its document exists.
 */
export async function photoRoute(
  request: Request,
  read: () => Promise<StoredFile>,
  fileName: string,
): Promise<Response> {
  try {
    return photoResponse(request, await read(), fileName);
  } catch (error) {
    if (
      isDomainError(error) &&
      (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED" || error.code === "FORBIDDEN")
    )
      return new Response("No encontrado", { status: 404 });
    throw error;
  }
}
