import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES } from "../domain/stored-file";
import { validPhoto } from "./photo-upload";

const jpeg = (size: number) =>
  Uint8Array.from({ length: size }, (_, index) => [0xff, 0xd8, 0xff][index] ?? 7);
const refusal = (message: string) => ({
  code: "VALIDATION_FAILED",
  details: { fieldErrors: { root: [message] } },
});

describe("validPhoto", () => {
  it("keeps a JPEG as image/jpeg, whatever the browser called it", () => {
    expect(validPhoto(jpeg(1200))).toEqual({ contentType: "image/jpeg", bytes: jpeg(1200) });
    expect(validPhoto(jpeg(MAX_PHOTO_BYTES)).bytes).toHaveLength(MAX_PHOTO_BYTES);
  });

  it("refuses nothing, a photo that wasn't reduced and what isn't a JPEG", () => {
    expect(() => validPhoto(new Uint8Array())).toThrow(
      expect.objectContaining(refusal("La foto llegó vacía. Vuelve a elegirla.")),
    );
    expect(() => validPhoto("foto")).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    expect(() => validPhoto(jpeg(MAX_PHOTO_BYTES + 1))).toThrow(
      expect.objectContaining(refusal("La foto pesa más de 2 MB. Vuelve a elegirla para que se reduzca.")),
    );
    // A PNG's signature.
    expect(() => validPhoto(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toThrow(
      expect.objectContaining(refusal("No se pudo leer la foto. Prueba con otra o con una captura.")),
    );
  });
});
