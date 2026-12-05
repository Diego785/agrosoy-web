import { and, eq } from "drizzle-orm";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { FileStore } from "../application/file-ports";
import type { FileKind } from "../domain/stored-file";
import { storedFiles } from "./files.tables";

export function drizzleFileStore(executor: DbExecutor): FileStore {
  const info = {
    id: storedFiles.id,
    byteSize: storedFiles.byteSize,
    uploadedAt: storedFiles.createdAt,
    uploadedByName: users.name,
  };
  const ofDocument = (kind: FileKind, ownerId: string) =>
    and(eq(storedFiles.kind, kind), eq(storedFiles.ownerId, ownerId));
  const remove = async (kind: FileKind, ownerId: string) =>
    (await executor.delete(storedFiles).where(ofDocument(kind, ownerId)).returning({ id: storedFiles.id }))
      .length > 0;

  return {
    async find(kind, ownerId) {
      const [row] = await executor
        .select(info)
        .from(storedFiles)
        .leftJoin(users, eq(users.id, storedFiles.uploadedBy))
        .where(ofDocument(kind, ownerId));
      return row;
    },

    async read(kind, ownerId) {
      const [row] = await executor
        .select({ ...info, contentType: storedFiles.contentType, bytes: storedFiles.data })
        .from(storedFiles)
        .leftJoin(users, eq(users.id, storedFiles.uploadedBy))
        .where(ofDocument(kind, ownerId));
      return row;
    },

    async replace(kind, ownerId, file, uploadedBy) {
      const replaced = await remove(kind, ownerId);
      await executor.insert(storedFiles).values({
        kind,
        ownerId,
        contentType: file.contentType,
        byteSize: file.bytes.byteLength,
        data: file.bytes,
        uploadedBy,
      });
      return { replaced };
    },

    remove,
  };
}
