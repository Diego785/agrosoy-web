import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import {
  collectionDeps,
  draftInput,
  noteDeps,
  seedNoteFixtures,
  type NoteFixtures,
} from "@test/note-fixtures";
import { testDb } from "@test/test-database";
import { recordPayment } from "@/modules/collections/application/collection-use-cases";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { drizzleStatementReader } from "@/modules/receivables/infrastructure/drizzle-statement-reader";
import { registerReturn } from "@/modules/sales/application/note-follow-ups";
import { confirmNote } from "@/modules/sales/application/note-lifecycle";
import { createDraftNote, getNote } from "@/modules/sales/application/note-use-cases";
import { technicianSummary } from "../application/technician-summary";
import { drizzleReportReader } from "./drizzle-report-reader";

const admin = actorWithRole("admin");
const deps = { reports: drizzleReportReader(testDb), statements: drizzleStatementReader(testDb) };

async function technicianNamed(name: string) {
  const { id } = await drizzleUserDirectory(testDb).create(
    newUserAccount({ name, username: name.toLowerCase(), role: "sales_technician" }),
    "temporary-password",
  );
  return actorWithRole("sales_technician", id, name);
}

async function confirmed(ids: NoteFixtures, overrides: Record<string, unknown>) {
  const { id } = await createDraftNote(noteDeps(), admin, draftInput(ids, overrides));
  // A cash note is paid as it is confirmed.
  const payment = overrides.paymentTerms === "cash" ? { currency: "USD", method: "cash" } : undefined;
  await confirmNote(noteDeps(), admin, id, { paperNumber: "", payment });
  return id;
}

/**
 * Favio sold Roberto US$ 2.200 of Fulvin on credit, of which 50 L (US$ 550) came back, and Tito
 * US$ 250 of 4-energy, an agrochemical, in cash. Saúl sold Roberto US$ 2.200 of Fulvin on credit.
 * Roberto then paid US$ 3.000, which settles the oldest debt first: Favio's.
 */
async function seedSales() {
  const ids = await seedNoteFixtures();
  const favio = await technicianNamed("Favio");
  const saul = await technicianNamed("Saul");
  const credit = await confirmed(ids, { noteDate: "2026-10-20", technicianId: favio.id });
  await confirmed(ids, {
    noteDate: "2026-10-21",
    technicianId: favio.id,
    customerId: ids.otherId,
    propertyId: ids.foreignPropertyId,
    paymentTerms: "cash",
    lines: [{ presentationId: ids.energy, quantity: "4", unitPrice: "62.5", freeOfCharge: "" }],
  });
  await confirmed(ids, { noteDate: "2026-10-26", technicianId: saul.id });
  const note = await getNote(noteDeps(), admin, credit);
  await registerReturn(noteDeps(), admin, {
    customerId: note.customer.id,
    campaignId: note.campaign.id,
    noteDate: "2026-10-28",
    receiverName: "Juan Mamani",
    paperNumber: "",
    lines: [{ originalLineId: note.lines[0]!.id, quantity: "50" }],
  });
  await recordPayment(collectionDeps(), admin, {
    customerId: ids.customerId,
    paymentDate: "2026-11-01",
    amount: "3000",
    exchangeRate: "6.96",
    currency: "USD",
    method: "transfer",
    target: "oldest_debt",
  });
  return { favio, saul };
}

describe("technician summary (report 1)", () => {
  it("gives each technician their net sales, split by terms and line, what was collected and the debt", async () => {
    const { favio, saul } = await seedSales();

    const summary = await technicianSummary(deps, admin, {});

    expect(summary.rows).toMatchObject([
      {
        technicianName: "Favio",
        campaign: { season: "summer", year: 2026 },
        netSales: "1900.00",
        withoutAgrochemicals: "1650.00",
        cash: "250.00",
        credit: "1650.00",
        collected: "1900.00",
        collectedPerMille: 1000,
        debt: "0.00",
      },
      {
        technicianName: "Saul",
        netSales: "2200.00",
        withoutAgrochemicals: "2200.00",
        cash: "0.00",
        credit: "2200.00",
        collected: "1350.00",
        collectedPerMille: 614,
        debt: "850.00",
      },
    ]);
    expect(summary.rows.map((row) => row.technicianId)).toEqual([favio.id, saul.id]);
    expect(summary.totals).toEqual({
      netSales: "4100.00",
      withoutAgrochemicals: "3850.00",
      cash: "250.00",
      credit: "3850.00",
      collected: "3250.00",
      collectedPerMille: 793,
      debt: "850.00",
    });
  });

  it("shows a technician only their own figures, whatever technician the address asks for (D62)", async () => {
    const { favio, saul } = await seedSales();

    const summary = await technicianSummary(deps, saul, { technician: favio.id });

    expect(summary.rows.map((row) => row.technicianName)).toEqual(["Saul"]);
    expect(summary.totals.netSales).toBe("2200.00");
  });

  it("is refused to whoever may not see reports", async () => {
    const keeper = actorWithRole("warehouse_keeper");
    await expect(
      technicianSummary(
        deps,
        { ...keeper, permissions: keeper.permissions.filter((p) => p !== "reports.view") },
        {},
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
