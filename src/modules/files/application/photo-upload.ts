import { DomainError } from "@/shared/domain/domain-error";
import { isJpeg, MAX_PHOTO_BYTES, PHOTO_CONTENT_TYPE } from "../domain/stored-file";
import type { NewFile } from "./file-ports";

const refuse = (message: string) =>
  new DomainError("VALIDATION_FAILED", { fieldErrors: { root: [message] } });

/** The uploaded bytes, checked to be a reduced JPEG photo whatever the browser claimed. */
export function validPhoto(bytes: unknown): NewFile {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw refuse("La foto llegó vacía. Vuelve a elegirla.");
  }
  if (bytes.length > MAX_PHOTO_BYTES) {
    throw refuse("La foto pesa más de 2 MB. Vuelve a elegirla para que se reduzca.");
  }
  if (!isJpeg(bytes)) throw refuse("No se pudo leer la foto. Prueba con otra o con una captura.");
  return { contentType: PHOTO_CONTENT_TYPE, bytes };
}
