import type { FileKind } from "../domain/stored-file";

/** A document's file as the pages show it, without its bytes. */
export type StoredFileInfo = {
  id: string;
  byteSize: number;
  uploadedAt: Date;
  uploadedByName: string | null;
};

export type StoredFile = StoredFileInfo & { contentType: string; bytes: Uint8Array };

export type NewFile = { contentType: string; bytes: Uint8Array };

/** Files kept in the database, one per document and kind (D67). */
export interface FileStore {
  find(kind: FileKind, ownerId: string): Promise<StoredFileInfo | undefined>;
  read(kind: FileKind, ownerId: string): Promise<StoredFile | undefined>;
  /** Keeps the file as the document's, deleting the one it had. */
  replace(kind: FileKind, ownerId: string, file: NewFile, uploadedBy: string): Promise<{ replaced: boolean }>;
  /** False when the document had none. */
  remove(kind: FileKind, ownerId: string): Promise<boolean>;
}
