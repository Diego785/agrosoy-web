import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { draftInput, noteDeps, seedNoteFixtures } from "@test/note-fixtures";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { campaigns } from "@/modules/campaigns/infrastructure/campaigns.table";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { ledgerEntries } from "@/modules/receivables/infrastructure/ledger.tables";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import { newUserAccount } from "@/modules/identity/domain/user-account";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { testDb } from "@test/test-database";
import { correctNote } from "../application/note-corrections";
import { confirmNote, voidNote } from "../application/note-lifecycle";
import {
  createDraftNote,
  discardDraftNote,
  getNote,
  listNotes,
  updateDraftNote,
} from "../application/note-use-cases";

const admin = actorWithRole("admin");
const deps = () => noteDeps();

describe("draft delivery notes", () => {
  it("saves a draft with its campaign, lines and totals", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(deps(), actorWithRole("sales_technician"), draftInput(ids));

    const note = await getNote(deps(), actorWithRole("warehouse_keeper"), id);
    expect(note).toMatchObject({
      status: "draft",
      number: null,
      noteDate: "2026-10-26",
      customer: { name: "Roberto Mamani" },
      property: { name: "El Carmen" },
      campaign: { season: "summer", year: 2026 },
      exchangeRate: "6.9600",
      receiver: { name: "Juan Mamani", relationship: "Hijo", documentId: null },
    });
    expect(
      note.lines.map((line) => [
        line.productName,
        line.quantity,
        line.unitPrice,
        line.freeOfCharge,
        line.total,
      ]),
    ).toEqual([
      ["Fulvin 40-22", "200.000", "11.0000", null, "2200.00"],
      ["4-energy", "2.000", "0.0000", "sample", "0.00"],
    ]);
    const { items } = await listNotes(deps(), admin, {});
    expect(items).toMatchObject([{ id, customerName: "Roberto Mamani", total: "2200.00", status: "draft" }]);
  });

  it("keeps a typed price to 4 decimals and rounds the line to the cent (D60)", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(
      deps(),
      admin,
      draftInput(ids, {
        lines: [{ presentationId: ids.fulvin, quantity: "300", unitPrice: "7,8833", freeOfCharge: "" }],
      }),
    );
    const note = await getNote(deps(), admin, id);
    expect(note.lines.map((line) => [line.unitPrice, line.total])).toEqual([["7.8833", "2364.99"]]);
    await expect(
      createDraftNote(
        deps(),
        admin,
        draftInput(ids, {
          lines: [{ presentationId: ids.fulvin, quantity: "1", unitPrice: "7.88333", freeOfCharge: "" }],
        }),
      ),
    ).rejects.toMatchObject({ details: { fieldErrors: { "lines.0.unitPrice": [expect.any(String)] } } });
  });

  it("leaves a credit note's rate for the payment only when marked, never a cash one's (D35)", async () => {
    const ids = await seedNoteFixtures();
    // The mark wins over whatever the field holds.
    const { id } = await createDraftNote(deps(), admin, draftInput(ids, { rateAtPayment: true }));
    expect((await getNote(deps(), admin, id)).exchangeRate).toBeNull();

    const rateError = {
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { exchangeRate: [expect.any(String)] } },
    };
    await expect(createDraftNote(deps(), admin, draftInput(ids, { exchangeRate: "" }))).rejects.toMatchObject(
      rateError,
    );
    await expect(
      createDraftNote(deps(), admin, draftInput(ids, { rateAtPayment: true, paymentTerms: "cash" })),
    ).rejects.toMatchObject(rateError);
    await expect(
      updateDraftNote(deps(), admin, id, draftInput(ids, { exchangeRate: "", paymentTerms: "cash" })),
    ).rejects.toMatchObject(rateError);
    await expect(
      createDraftNote(deps(), admin, draftInput(ids, { exchangeRate: "doce" })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("replaces the lines when a draft is edited, and can discard it", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(deps(), admin, draftInput(ids));
    await updateDraftNote(
      deps(),
      admin,
      id,
      draftInput(ids, {
        lines: [{ presentationId: ids.energy, quantity: "12", unitPrice: "62.5", freeOfCharge: "" }],
      }),
    );
    expect((await getNote(deps(), admin, id)).lines.map((line) => line.total)).toEqual(["750.00"]);

    await discardDraftNote(deps(), admin, id);
    await expect(getNote(deps(), admin, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("checks the date's campaign, the property's owner and the prices", async () => {
    const ids = await seedNoteFixtures();
    await expect(
      createDraftNote(
        deps(),
        admin,
        draftInput(ids, {
          noteDate: "2026-09-30",
          propertyId: ids.foreignPropertyId,
          lines: [{ presentationId: ids.fulvin, quantity: "1", unitPrice: "", freeOfCharge: "" }],
        }),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { "lines.0.unitPrice": [expect.any(String)] } },
    });
    await expect(
      createDraftNote(
        deps(),
        admin,
        draftInput(ids, { noteDate: "2026-09-30", propertyId: ids.foreignPropertyId }),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { noteDate: [expect.any(String)], propertyId: [expect.any(String)] } },
    });
  });

  it("takes the campaign before or after the date's when chosen, while that one is open (D37)", async () => {
    const ids = await seedNoteFixtures();
    const campaignDeps = { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) };
    const winter = { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" };
    const { id: winterId } = await createCampaign(campaignDeps, admin, winter);
    const { id: olderId } = await createCampaign(campaignDeps, admin, {
      ...winter,
      year: 2025,
      startsOn: "2025-04-01",
      endsOn: "2025-09-30",
    });

    // The north still delivers winter product on 26 October, in summer's sales period.
    const { id } = await createDraftNote(deps(), admin, draftInput(ids, { campaignId: winterId }));
    expect(await getNote(deps(), admin, id)).toMatchObject({
      noteDate: "2026-10-26",
      campaign: { season: "winter", year: 2026 },
    });
    const later = (await createDraftNote(deps(), admin, draftInput(ids, { campaignId: winterId }))).id;
    await confirmNote(deps(), admin, id, { paperNumber: "" });
    expect(await testDb.select({ campaignId: ledgerEntries.campaignId }).from(ledgerEntries)).toEqual([
      { campaignId: winterId },
    ]);

    // The east has started summer before the day summer was given: a September note can take it.
    const [summer] = await testDb
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(eq(campaigns.season, "summer"));
    const east = draftInput(ids, { noteDate: "2026-09-15", campaignId: summer!.id });
    const { id: eastId } = await createDraftNote(deps(), admin, east);
    expect(await getNote(deps(), admin, eastId)).toMatchObject({
      noteDate: "2026-09-15",
      campaign: { season: "summer", year: 2026 },
    });

    // Only the campaigns right next to the date's, and only while open.
    await expect(
      createDraftNote(deps(), admin, draftInput(ids, { campaignId: olderId })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { campaignId: [expect.any(String)] } },
    });
    await testDb.update(campaigns).set({ status: "closed" }).where(eq(campaigns.id, winterId));
    await expect(
      createDraftNote(deps(), admin, draftInput(ids, { campaignId: winterId })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(confirmNote(deps(), admin, later, { paperNumber: "" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { noteDate: [expect.any(String)] } },
    });
    // Closing blocks new documents dated in it, even when they would take its neighbor.
    await expect(createDraftNote(deps(), admin, east)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { noteDate: [expect.any(String)] } },
    });
  });

  it("records who hands the product over and the carrier", async () => {
    const ids = await seedNoteFixtures();
    const users = drizzleUserDirectory(testDb);
    const { id: keeperId } = await users.create(
      newUserAccount({
        name: "Mario Rojas",
        username: "mrojas",
        role: "warehouse_keeper",
        position: "Encargado de almacén",
      }),
      "temporary-password",
    );
    const { id } = await createDraftNote(
      deps(),
      admin,
      draftInput(ids, {
        handedOverById: keeperId,
        carrierName: "Transportes Chiquitano",
        carrierVehicle: "Volvo 2345-XYZ",
        carrierDocumentId: "4567890 sc",
      }),
    );
    expect(await getNote(deps(), admin, id)).toMatchObject({
      handedOverBy: { id: keeperId, name: "Mario Rojas", position: "Encargado de almacén" },
      carrier: { name: "Transportes Chiquitano", vehicle: "Volvo 2345-XYZ", documentId: "4567890 SC" },
    });

    const { id: plain } = await createDraftNote(deps(), admin, draftInput(ids));
    expect(await getNote(deps(), admin, plain)).toMatchObject({
      handedOverBy: null,
      carrier: { name: null, vehicle: null, documentId: null },
    });
    await expect(
      createDraftNote(deps(), admin, draftInput(ids, { handedOverById: crypto.randomUUID() })),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      details: { fieldErrors: { handedOverById: [expect.any(String)] } },
    });
  });

  it("keeps a free line's commercial value without charging it (D41)", async () => {
    const ids = await seedNoteFixtures();
    const { id } = await createDraftNote(
      deps(),
      admin,
      draftInput(ids, {
        lines: [
          { presentationId: ids.fulvin, quantity: "200", unitPrice: "11", freeOfCharge: "" },
          { presentationId: ids.energy, quantity: "2", unitPrice: "62.5", freeOfCharge: "bonus" },
        ],
      }),
    );
    const note = await getNote(deps(), admin, id);
    expect(note.lines.map((line) => [line.freeOfCharge, line.unitPrice, line.total])).toEqual([
      [null, "11.0000", "2200.00"],
      ["bonus", "62.5000", "0.00"],
    ]);
    expect((await listNotes(deps(), admin, {})).items[0]?.total).toBe("2200.00");
  });

  it("finds notes by number, customer, technician, product and dates, without voided ones", async () => {
    const ids = await seedNoteFixtures();
    const { id: technicianId } = await drizzleUserDirectory(testDb).create(
      newUserAccount({ name: "Favio Añez", username: "fanez", role: "sales_technician" }),
      "temporary-password",
    );
    const confirmed = async (overrides: object) => {
      const { id } = await createDraftNote(deps(), admin, draftInput(ids, overrides));
      await confirmNote(deps(), admin, id, { paperNumber: "" });
      return id;
    };
    const roberto = await confirmed({ noteDate: "2026-10-26", technicianId });
    const tito = await confirmed({
      customerId: ids.otherId,
      propertyId: "",
      noteDate: "2026-11-01",
      lines: [{ presentationId: ids.energy, quantity: "4", unitPrice: "62.5", freeOfCharge: "" }],
    });
    const voided = await confirmed({ noteDate: "2026-11-02" });
    await voidNote(deps(), admin, voided, { reason: "Se cargó dos veces" });

    const found = async (input: object) =>
      (await listNotes(deps(), admin, input)).items.map((item) => item.id);
    expect(await found({})).toEqual([tito, roberto]);
    expect(await found({ status: "all" })).toEqual([voided, tito, roberto]);
    expect(await found({ status: "voided" })).toEqual([voided]);
    expect(await found({ text: "2" })).toEqual([tito]);
    expect(await found({ text: "MAMANI" })).toEqual([roberto]);
    expect(await found({ text: "añez" })).toEqual([roberto]);
    expect(await found({ text: "FAVIO" })).toEqual([roberto]);
    // Roberto's note brings 4-energy as a sample; Tito's sells it.
    expect(await found({ text: "energy" })).toEqual([tito, roberto]);
    expect(await found({ text: "fulvin" })).toEqual([roberto]);
    expect(await found({ from: "2026-10-30" })).toEqual([tito]);
    expect(await found({ to: "2026-10-30" })).toEqual([roberto]);
    expect((await listNotes(deps(), admin, { text: "fulvin" })).items).toMatchObject([
      { id: roberto, technicianName: "Favio Añez", imported: false },
    ]);
  });

  it("lets warehouse keepers read notes but not write them", async () => {
    const ids = await seedNoteFixtures();
    await expect(
      createDraftNote(deps(), actorWithRole("warehouse_keeper"), draftInput(ids)),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("correcting a confirmed note's campaign (D69)", () => {
  it("moves its debt to the campaign next to its date's, unless payments are applied to it", async () => {
    const ids = await seedNoteFixtures();
    const campaignDeps = { campaigns: drizzleCampaignRepository(testDb), audit: drizzleAuditTrail(testDb) };
    const winter = { season: "winter", year: 2026, startsOn: "2026-04-01", endsOn: "2026-09-30" };
    const { id: winterId } = await createCampaign(campaignDeps, admin, winter);
    const { id: olderId } = await createCampaign(campaignDeps, admin, {
      ...winter,
      year: 2025,
      startsOn: "2025-04-01",
      endsOn: "2025-09-30",
    });
    const { id } = await createDraftNote(deps(), admin, draftInput(ids));
    await confirmNote(deps(), admin, id, { paperNumber: "" });
    const lines = (await getNote(deps(), admin, id)).lines.map((line) => ({
      lineId: line.id,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    }));
    const input = { reason: "Era del invierno del norte", lines };

    await expect(correctNote(deps(), admin, id, { ...input, campaignId: olderId })).rejects.toMatchObject({
      details: {
        fieldErrors: {
          campaignId: ["Elige la campaña de la fecha, la anterior o la siguiente, si está abierta."],
        },
      },
    });
    await correctNote(deps(), admin, id, { ...input, campaignId: winterId });
    expect(await getNote(deps(), admin, id)).toMatchObject({ campaign: { season: "winter", year: 2026 } });
    // The summer entry is reversed and the debt posted in winter, both on the note's date.
    const entries = await testDb
      .select({
        id: ledgerEntries.id,
        campaignId: ledgerEntries.campaignId,
        date: ledgerEntries.entryDate,
        amount: ledgerEntries.amount,
        reverses: ledgerEntries.reversesEntryId,
      })
      .from(ledgerEntries);
    const standing = entries.filter(
      (entry) => entry.reverses === null && !entries.some((other) => other.reverses === entry.id),
    );
    expect(standing.map(({ campaignId, date, amount }) => ({ campaignId, date, amount }))).toEqual([
      { campaignId: winterId, date: "2026-10-26", amount: "2200.00" },
    ]);
    expect(entries.filter((entry) => entry.reverses).map((entry) => [entry.date, entry.amount])).toEqual([
      ["2026-10-26", "-2200.00"],
    ]);

    const { id: cashId } = await createDraftNote(deps(), admin, draftInput(ids, { paymentTerms: "cash" }));
    await confirmNote(deps(), admin, cashId, {
      paperNumber: "",
      payment: { currency: "USD", method: "qr" },
    });
    const cashLines = (await getNote(deps(), admin, cashId)).lines.map((line) => ({
      lineId: line.id,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    }));
    await expect(
      correctNote(deps(), admin, cashId, { ...input, lines: cashLines, campaignId: winterId }),
    ).rejects.toMatchObject({
      details: {
        fieldErrors: {
          campaignId: [
            "Tiene pagos aplicados a esta boleta: para cambiar la campaña, anúlala y vuelve a crearla.",
          ],
        },
      },
    });
  });
});
