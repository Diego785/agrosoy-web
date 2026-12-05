import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { collectionDeps, draftInput, noteDeps, seedNoteFixtures } from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { confirmNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote } from "@/modules/sales/application/note-use-cases";
import type { Role } from "@/shared/domain/role";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { recordPayment, voidPayment } from "../application/collection-use-cases";
import {
  attachPaymentProof,
  paymentProofFile,
  paymentProofOf,
  removePaymentProof,
} from "../application/payment-proof";
import { drizzlePaymentRepository } from "./drizzle-collection-repositories";

const deps = () => ({
  payments: drizzlePaymentRepository(testDb),
  files: drizzleFileStore(testDb),
  audit: drizzleAuditTrail(testDb),
});
const photo = (fill: number) =>
  Uint8Array.from({ length: 1500 }, (_, index) => [0xff, 0xd8, 0xff][index] ?? fill);

async function user(name: string, role: Role) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase().replace(/\W/g, ""), role }),
    "temporary-password",
  );
  return actorWithRole(role, id, name);
}

/** Roberto owes a note of US$ 2.200 and pays US$ 1.000 by transfer. */
async function payment() {
  const ids = await seedNoteFixtures();
  const office = await user("Lucía Rojas", "admin");
  const { id: noteId } = await createDraftNote(noteDeps(), office, draftInput(ids));
  await confirmNote(noteDeps(), office, noteId, { paperNumber: "" });
  const { id } = await recordPayment(collectionDeps(), office, {
    customerId: ids.customerId,
    paymentDate: "2026-11-02",
    amount: "1000",
    exchangeRate: "6.96",
    currency: "USD",
    method: "transfer",
    target: "oldest_debt",
  });
  return { id, office };
}

describe("payment proof (M6, D67)", () => {
  it("keeps the proof's photo for whoever handles payments, and a voided payment keeps its own", async () => {
    const { id, office } = await payment();

    await attachPaymentProof(deps(), office, id, photo(1));
    expect(await paymentProofOf(deps(), office, id)).toMatchObject({
      byteSize: 1500,
      uploadedByName: "Lucía Rojas",
    });

    await voidPayment(collectionDeps(), office, id, { reason: "Cargado dos veces" });
    await expect(attachPaymentProof(deps(), office, id, photo(2))).rejects.toMatchObject({
      code: "INVALID_STATE",
    });
    await expect(removePaymentProof(deps(), office, id)).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect((await paymentProofFile(deps(), office, id)).bytes).toEqual(photo(1));
  });

  it("is only for whoever handles payments", async () => {
    const { id, office } = await payment();
    const favio = await user("Favio Añez", "sales_technician");
    await attachPaymentProof(deps(), office, id, photo(1));

    await expect(paymentProofOf(deps(), favio, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(paymentProofFile(deps(), favio, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(attachPaymentProof(deps(), favio, id, photo(2))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    await removePaymentProof(deps(), office, id);
    expect(await paymentProofOf(deps(), office, id)).toBeNull();
  });
});
