import { eq, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { draftInput, noteDeps, seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { storedFiles } from "@/modules/files/infrastructure/files.tables";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { Role } from "@/shared/domain/role";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { auditLog } from "@/shared/infrastructure/audit/audit-log.table";
import { confirmNote, voidNote } from "../application/note-lifecycle";
import {
  attachSignedCopy,
  removeSignedCopy,
  signedCopyFile,
  signedCopyOf,
} from "../application/note-signed-copy";
import { createDraftNote } from "../application/note-use-cases";
import { drizzleNoteRepository } from "./drizzle-note-repository";

const admin = actorWithRole("admin");
const deps = () => ({
  notes: drizzleNoteRepository(testDb),
  files: drizzleFileStore(testDb),
  audit: drizzleAuditTrail(testDb),
});
/** A JPEG's signature followed by `fill`, so two photos tell apart. */
const photo = (fill: number, size = 2000) =>
  Uint8Array.from({ length: size }, (_, index) => [0xff, 0xd8, 0xff][index] ?? fill);

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

async function notes() {
  const ids = await seedNoteFixtures();
  const { id: confirmed } = await createDraftNote(noteDeps(), admin, draftInput(ids));
  await confirmNote(noteDeps(), admin, confirmed, { paperNumber: "" });
  const { id: draft } = await createDraftNote(noteDeps(), admin, draftInput(ids));
  return { confirmed, draft };
}

describe("signed copy of a delivery note (M5, D67)", () => {
  it("keeps the photo of a confirmed note, and a new one replaces it", async () => {
    const { confirmed } = await notes();
    const favio = await user("Favio Añez", "sales_technician");
    const saul = await user("Saúl Ávila", "warehouse_keeper");

    expect(await signedCopyOf(deps(), favio, confirmed)).toBeNull();
    await attachSignedCopy(deps(), favio, confirmed, photo(1));
    expect(await signedCopyOf(deps(), saul, confirmed)).toMatchObject({
      byteSize: 2000,
      uploadedByName: "Favio Añez",
    });

    await attachSignedCopy(deps(), favio, confirmed, photo(2, 3000));
    // A keeper sees notes, so the photo too.
    const file = await signedCopyFile(deps(), saul, confirmed);
    expect(file).toMatchObject({ contentType: "image/jpeg", byteSize: 3000 });
    expect(file.bytes).toEqual(photo(2, 3000));
    expect(await testDb.$count(storedFiles)).toBe(1);

    await removeSignedCopy(deps(), favio, confirmed);
    await removeSignedCopy(deps(), favio, confirmed);
    expect(await signedCopyOf(deps(), favio, confirmed)).toBeNull();
    await expect(signedCopyFile(deps(), favio, confirmed)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const entries = await testDb
      .select({ action: auditLog.action, payload: auditLog.payload })
      .from(auditLog)
      .where(like(auditLog.action, "%signed_copy"))
      .orderBy(auditLog.occurredAt);
    expect(entries).toEqual([
      { action: "sales.attach_signed_copy", payload: { number: 1, replaced: false } },
      { action: "sales.attach_signed_copy", payload: { number: 1, replaced: true } },
      { action: "sales.remove_signed_copy", payload: { number: 1 } },
    ]);
  });

  it("takes none on a draft, a voided note keeps its own, and only who writes notes uploads", async () => {
    const { confirmed, draft } = await notes();
    const favio = await user("Favio Añez", "sales_technician");
    const saul = await user("Saúl Ávila", "warehouse_keeper");

    await expect(attachSignedCopy(deps(), favio, draft, photo(1))).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(attachSignedCopy(deps(), saul, confirmed, photo(1))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      attachSignedCopy(deps(), favio, confirmed, new Uint8Array([1, 2, 3, 4])),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await attachSignedCopy(deps(), favio, confirmed, photo(1));
    await voidNote(noteDeps(), admin, confirmed, { reason: "Precio equivocado" });
    await expect(attachSignedCopy(deps(), favio, confirmed, photo(2))).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(removeSignedCopy(deps(), favio, confirmed)).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect((await signedCopyFile(deps(), favio, confirmed)).bytes).toEqual(photo(1));
    expect(
      await testDb
        .select({ kind: storedFiles.kind })
        .from(storedFiles)
        .where(eq(storedFiles.ownerId, confirmed)),
    ).toEqual([{ kind: "signed_copy" }]);
  });
});
