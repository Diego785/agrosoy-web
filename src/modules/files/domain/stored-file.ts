/**
 * What a stored file belongs to (D67): the photo of a delivery note's signed paper copy, of a
 * payment's proof, of a travel expense's receipt, of a vehicle cost's invoice (D68), each receipt
 * with its back too, or of a legal case's memorial (D74). A document has at most one file of each kind.
 */
export const FILE_KINDS = [
  "signed_copy",
  "payment_proof",
  "expense_receipt",
  "expense_receipt_back",
  "vehicle_cost_receipt",
  "vehicle_cost_receipt_back",
  "legal_memorial",
] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** Photos are always stored as JPEG: the browser reduces them to about 1,600 px before uploading. */
export const PHOTO_CONTENT_TYPE = "image/jpeg";

/** A reduced photo weighs well under 1 MB; anything past this wasn't reduced. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** A JPEG starts with FF D8 FF, whatever name or type the browser gave it. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
