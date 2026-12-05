import { describe, expect, it } from "vitest";
import { photoFromForm, photoResponse } from "./photo-response";

const file = {
  id: "7f3c2a10-0000-4000-8000-000000000001",
  byteSize: 4,
  uploadedAt: new Date("2026-12-03T14:00:00Z"),
  uploadedByName: "Favio Añez",
  contentType: "image/jpeg",
  bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]),
};

describe("photoResponse", () => {
  it("serves the photo privately, to be checked again on each view", async () => {
    const response = photoResponse(
      new Request("http://localhost/notes/x/signed-copy"),
      file,
      "copia-firmada.jpg",
    );

    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "image/jpeg",
      "content-length": "4",
      "cache-control": "private, no-cache",
      etag: `"${file.id}"`,
      "x-content-type-options": "nosniff",
      "content-disposition": 'inline; filename="copia-firmada.jpg"',
    });
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(file.bytes);
  });

  it("answers 304 while the browser already has it", () => {
    const request = new Request("http://localhost/notes/x/signed-copy", {
      headers: { "If-None-Match": `"${file.id}"` },
    });
    const response = photoResponse(request, file, "copia-firmada.jpg");
    expect(response.status).toBe(304);
    expect(response.body).toBeNull();
  });
});

describe("photoFromForm", () => {
  it("reads the uploaded photo, or nothing", async () => {
    const data = new FormData();
    data.append("photo", new Blob([file.bytes]), "foto.jpg");
    expect(await photoFromForm(data)).toEqual(file.bytes);
    expect(await photoFromForm(new FormData())).toEqual(new Uint8Array());
  });
});
