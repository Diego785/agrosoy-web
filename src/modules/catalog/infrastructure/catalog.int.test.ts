import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import { testDb } from "@test/test-database";
import { createCampaign } from "@/modules/campaigns/application/campaign-use-cases";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { createZone } from "@/modules/customers/application/customer-use-cases";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import {
  addPresentation,
  createProduct,
  listProducts,
  priceSheet,
  productsPage,
  referencePrice,
  savePrices,
  setPresentationActive,
  setProductActive,
  updateProduct,
} from "../application/catalog-use-cases";
import {
  createProductLine,
  listProductLines,
  productLineOptions,
  setProductLineActive,
  updateProductLine,
} from "../application/product-line-use-cases";
import { catalogLookups } from "./catalog-lookups";
import { drizzlePriceRepository, drizzleProductRepository } from "./drizzle-catalog-repositories";
import { drizzleProductLineRepository } from "./drizzle-product-line-repository";

const admin = actorWithRole("admin");

function deps() {
  return {
    products: drizzleProductRepository(testDb),
    lines: drizzleProductLineRepository(testDb),
    prices: drizzlePriceRepository(testDb),
    lookups: catalogLookups(testDb),
    audit: drizzleAuditTrail(testDb),
  };
}

const fulvin = {
  name: "Fulvin 40-22",
  line: "fertilizers",
  presentations: [{ content: "20", unit: "l", saleUnit: "measure" }],
};

async function campaignAndZone() {
  const audit = drizzleAuditTrail(testDb);
  const { id: campaignId } = await createCampaign(
    { campaigns: drizzleCampaignRepository(testDb), audit },
    admin,
    {
      season: "summer",
      year: 2026,
      startsOn: "2026-10-01",
      endsOn: "2027-03-31",
    },
  );
  const { id: zoneId } = await createZone({ zones: drizzleZoneRepository(testDb), audit }, admin, {
    name: "Cuatro Cañadas",
  });
  return { campaignId, zoneId };
}

describe("products", () => {
  it("gives each presentation a code: Agrosoil's, or the next free number", async () => {
    const first = await createProduct(deps(), admin, fulvin);
    const { id, codes } = await createProduct(deps(), admin, {
      name: "4-energy",
      line: "agrochemicals",
      presentations: [
        { code: "26", content: "250", unit: "ml", saleUnit: "container" },
        { content: "1", unit: "l", saleUnit: "container" },
      ],
    });

    expect(first.codes).toEqual(["001"]);
    expect(codes).toEqual(["026", "027"]);
    const products = await listProducts(deps(), actorWithRole("sales_technician"), { text: "" });
    // By code: Fulvin's 001 comes before 4-energy's 026.
    expect(products.map((product) => product.name)).toEqual(["Fulvin 40-22", "4-energy"]);
    expect(products[1]).toMatchObject({
      id,
      line: { id: "agrochemicals", name: "Agroquímicos", isAgrochemical: true },
      isActive: true,
    });
    expect(products[1]?.presentations.map((p) => `${p.code} ${p.content} ${p.unit}`)).toEqual([
      "026 250.000 ml",
      "027 1.000 l",
    ]);
    const added = await addPresentation(deps(), admin, id, {
      content: "10",
      unit: "ml",
      saleUnit: "container",
    });
    expect(added.code).toBe("028");
  });

  it("counts pieces: a bag of 50 sheets", async () => {
    const { id } = await createProduct(deps(), admin, {
      name: "Papel Hidrosensible",
      line: "agrochemicals",
      presentations: [{ code: "020", content: "50", unit: "u", saleUnit: "container" }],
    });
    expect((await listProducts(deps(), admin, { text: "020" }))[0]).toMatchObject({
      id,
      presentations: [{ code: "020", content: "50.000", unit: "u" }],
    });
  });

  it("rejects repeated names and presentations", async () => {
    const { id } = await createProduct(deps(), admin, fulvin);
    await expect(createProduct(deps(), admin, { ...fulvin, name: "fulvin  40-22" })).rejects.toMatchObject({
      code: "DUPLICATE",
      details: { field: "name" },
    });
    await expect(
      addPresentation(deps(), admin, id, { content: "20.0", unit: "l", saleUnit: "container" }),
    ).rejects.toMatchObject({ code: "DUPLICATE", details: { field: "content" } });
    await expect(
      createProduct(deps(), admin, {
        ...fulvin,
        name: "Otro",
        presentations: [fulvin.presentations[0], fulvin.presentations[0]],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      addPresentation(deps(), admin, id, { code: "1", content: "5", unit: "l", saleUnit: "container" }),
    ).rejects.toMatchObject({ code: "DUPLICATE", details: { field: "code" } });
  });

  it("finds products by name or code and edits them", async () => {
    const { id } = await createProduct(deps(), admin, fulvin);
    await updateProduct(deps(), admin, id, { name: "Fulvin 40-22 Plus", line: "fertilizers" });
    expect((await listProducts(deps(), admin, { text: "plus" })).map((p) => p.name)).toEqual([
      "Fulvin 40-22 Plus",
    ]);
    expect((await listProducts(deps(), admin, { text: "1" })).map((p) => p.name)).toEqual([
      "Fulvin 40-22 Plus",
    ]);
    expect(await listProducts(deps(), admin, { text: "", line: "agrochemicals" })).toEqual([]);
  });

  it("deactivates products and presentations without deleting them", async () => {
    const { campaignId } = await campaignAndZone();
    const { id } = await createProduct(deps(), admin, {
      ...fulvin,
      presentations: [
        { content: "20", unit: "l", saleUnit: "measure" },
        { content: "5", unit: "l", saleUnit: "measure" },
      ],
    });
    const product = (await listProducts(deps(), admin, { text: "" }))[0]!;
    const fiveLiters = product.presentations.find((p) => p.content === "5.000")!;

    await setPresentationActive(deps(), admin, id, fiveLiters.id, false);
    expect((await priceSheet(deps(), admin, { campaignId })).map((row) => row.presentation.code)).toEqual([
      "001",
    ]);

    await setProductActive(deps(), admin, id, false);
    expect(await listProducts(deps(), admin, { text: "" })).toEqual([]);
    expect(await priceSheet(deps(), admin, { campaignId })).toEqual([]);
    const inactive = await listProducts(deps(), admin, { text: "", status: "inactive" });
    expect(inactive[0]).toMatchObject({ id, isActive: false });
    expect(inactive[0]?.presentations.map((p) => [p.code, p.isActive])).toEqual([
      ["001", true],
      ["002", false],
    ]);

    await setProductActive(deps(), admin, id, true);
    expect((await listProducts(deps(), admin, { text: "" }))[0]?.presentations).toHaveLength(1);
    await expect(setPresentationActive(deps(), admin, id, crypto.randomUUID(), true)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("lists products a page at a time, or several pages for a phone", async () => {
    for (let index = 1; index <= 21; index++) {
      await createProduct(deps(), admin, { ...fulvin, name: `Producto ${String(index).padStart(2, "0")}` });
    }
    const first = await productsPage(deps(), admin, { text: "" });
    expect(first).toMatchObject({ total: 21, page: 1, pages: 1, pageSize: 20 });
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.name).toBe("Producto 01");

    const second = await productsPage(deps(), admin, { text: "", page: "2" });
    expect(second.items.map((product) => product.name)).toEqual(["Producto 21"]);
    expect(second.items[0]?.presentations).toHaveLength(1);

    expect((await productsPage(deps(), admin, { text: "", pages: "2" })).items).toHaveLength(21);
    expect((await productsPage(deps(), admin, { text: "producto 2" })).total).toBe(2);
  });

  it("only lets catalog managers change products", async () => {
    await expect(createProduct(deps(), actorWithRole("sales_technician"), fulvin)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("product lines (D70)", () => {
  it("starts with the two lines, and administration adds and changes its own", async () => {
    const lines = async () =>
      (await listProductLines(deps(), admin)).map((line) => [
        line.name,
        line.isAgrochemical,
        line.productCount,
      ]);
    expect(await lines()).toEqual([
      ["Agroquímicos", true, 0],
      ["Fertilizantes", false, 0],
    ]);

    const { id } = await createProductLine(deps(), admin, { name: "  Envases ", isAgrochemical: false });
    await createProduct(deps(), admin, { ...fulvin, name: "Bidón 20 L", line: id });
    expect(await lines()).toEqual([
      ["Agroquímicos", true, 0],
      ["Envases", false, 1],
      ["Fertilizantes", false, 0],
    ]);
    expect((await listProducts(deps(), admin, { text: "", line: id })).map((p) => p.name)).toEqual([
      "Bidón 20 L",
    ]);

    await updateProductLine(deps(), admin, id, { name: "Envases y bidones", isAgrochemical: true });
    expect((await listProducts(deps(), admin, { text: "" }))[0]?.line).toEqual({
      id,
      name: "Envases y bidones",
      isAgrochemical: true,
    });

    for (const name of ["FERTILIZANTES", "envases y  bidones"]) {
      await expect(createProductLine(deps(), admin, { name, isAgrochemical: false })).rejects.toMatchObject({
        code: "DUPLICATE",
        details: { field: "name" },
      });
    }
    await expect(
      updateProductLine(deps(), admin, "fertilizers", { name: "agroquimicos", isAgrochemical: false }),
    ).rejects.toMatchObject({ code: "DUPLICATE", details: { field: "name" } });
  });

  it("stops offering a deactivated line, which its products keep", async () => {
    const { id } = await createProductLine(deps(), admin, { name: "Semillas", isAgrochemical: false });
    const { id: productId } = await createProduct(deps(), admin, { ...fulvin, line: id });
    await setProductLineActive(deps(), admin, id, false);

    const inactive = { details: { fieldErrors: { line: ["Elige una línea activa."] } } };
    await expect(createProduct(deps(), admin, { ...fulvin, name: "Otro", line: id })).rejects.toMatchObject(
      inactive,
    );
    await expect(
      createProduct(deps(), admin, { ...fulvin, name: "Otro", line: "no existe" }),
    ).rejects.toMatchObject(inactive);
    const offered = async (keep?: string) =>
      (await productLineOptions(deps(), admin, keep)).map((line) => line.name);
    expect(await offered()).toEqual(["Agroquímicos", "Fertilizantes"]);
    expect(await offered(id)).toEqual(["Agroquímicos", "Fertilizantes", "Semillas"]);

    await updateProduct(deps(), admin, productId, { name: "Fulvin Plus", line: id });
    await updateProduct(deps(), admin, productId, { name: "Fulvin Plus", line: "fertilizers" });
    await expect(
      updateProduct(deps(), admin, productId, { name: "Fulvin Plus", line: id }),
    ).rejects.toMatchObject(inactive);

    await setProductLineActive(deps(), admin, id, true);
    await updateProduct(deps(), admin, productId, { name: "Fulvin Plus", line: id });
  });

  it("is kept by whoever manages the catalog", async () => {
    const technician = actorWithRole("sales_technician");
    const forbidden = { code: "FORBIDDEN" };
    expect(await listProductLines(deps(), technician)).toHaveLength(2);
    await expect(
      createProductLine(deps(), technician, { name: "Envases", isAgrochemical: false }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      updateProductLine(deps(), technician, "fertilizers", { name: "Otra", isAgrochemical: false }),
    ).rejects.toMatchObject(forbidden);
    await expect(setProductLineActive(deps(), technician, "fertilizers", false)).rejects.toMatchObject(
      forbidden,
    );
    await expect(setProductLineActive(deps(), admin, "no existe", false)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("reference prices", () => {
  it("keeps a general price and zone prices, and suggests the zone's first", async () => {
    const { campaignId, zoneId } = await campaignAndZone();
    await createProduct(deps(), admin, fulvin);
    const [row] = await priceSheet(deps(), admin, { campaignId });
    const presentationId = row!.presentation.id;

    await savePrices(deps(), admin, { campaignId, zoneId: "", prices: [{ presentationId, price: "9" }] });
    await savePrices(deps(), admin, { campaignId, zoneId, prices: [{ presentationId, price: "8,50" }] });
    // Saving again updates instead of failing on the unique key.
    await savePrices(deps(), admin, { campaignId, zoneId: "", prices: [{ presentationId, price: "9.25" }] });

    expect((await priceSheet(deps(), admin, { campaignId }))[0]?.price).toBe("9.25");
    expect(await referencePrice(deps(), { campaignId, zoneId, presentationId })).toBe("8.50");
    expect(await referencePrice(deps(), { campaignId, zoneId: null, presentationId })).toBe("9.25");

    await savePrices(deps(), admin, { campaignId, zoneId, prices: [{ presentationId, price: "" }] });
    expect(await referencePrice(deps(), { campaignId, zoneId, presentationId })).toBe("9.25");
  });

  it("rejects unknown campaigns and malformed prices", async () => {
    const { campaignId } = await campaignAndZone();
    const { id } = await createProduct(deps(), admin, fulvin);
    await expect(
      savePrices(deps(), admin, { campaignId: crypto.randomUUID(), prices: [] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      savePrices(deps(), admin, { campaignId, prices: [{ presentationId: id, price: "9.999" }] }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
