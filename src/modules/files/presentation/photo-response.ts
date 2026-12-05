import "server-only";
import type { StoredFile } from "../application/file-ports";

/** The uploaded photo from a server action's form, as bytes; empty when none came. */
export async function photoFromForm(data: FormData): Promise<Uint8Array> {
  const photo = data.get("photo");
  return photo instanceof Blob ? new Uint8Array(await photo.arrayBuffer()) : new Uint8Array();
}

/**
 * A stored photo for the browser: private (it sits behind the session) and checked again on each
 * view, answered with 304 while it hasn't changed.
 */
export function photoResponse(request: Request, file: StoredFile, fileName: string): Response {
  const etag = `"${file.id}"`;
  const headers = {
    "Cache-Control": "private, no-cache",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: file.contentType }), {
    headers: {
      ...headers,
      "Content-Type": file.contentType,
      "Content-Length": String(file.byteSize),
      "Content-Disposition": `inline; filename="${fileName}"`,
    },
  });
}
