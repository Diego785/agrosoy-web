import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { listCampaigns } from "@/modules/campaigns/application/campaign-use-cases";
import { noteCampaigns } from "@/modules/campaigns/domain/campaign";
import { currentRate } from "@/modules/collections/application/collection-use-cases";
import { drizzleDailyRateRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { followOfficialRateToday } from "@/modules/collections/presentation/follow-official-rate";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { listProducts, priceSheet } from "@/modules/catalog/application/catalog-use-cases";
import { catalogDeps } from "@/modules/catalog/presentation/catalog-deps";
import { listAllZones } from "@/modules/customers/application/customer-use-cases";
import {
  authorizedReceivers,
  customerProperties,
  customers,
} from "@/modules/customers/infrastructure/customers.tables";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { identityTechnicianLookup } from "@/modules/customers/infrastructure/identity-technician-lookup";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import { readInventorySettings } from "@/modules/inventory/application/inventory-settings";
import { drizzleStockReader } from "@/modules/inventory/infrastructure/drizzle-stock-reader";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { getDb, type DbExecutor } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";

export type NoteFormOptions = Awaited<ReturnType<typeof loadNoteFormOptions>>;

/**
 * Everything the note form needs to work without round trips: active customers with their
 * properties and receivers, presentations, open campaigns and their reference prices.
 */
export async function loadNoteFormOptions(actor: Actor) {
  assertCan(actor, "notes.manage");
  const db = getDb();
  const [customerRows, propertyRows, receiverRows, products, campaigns, zones, technicians, users] =
    await Promise.all([
      db
        .select({
          id: customers.id,
          code: customers.code,
          name: customers.name,
          taxId: customers.taxId,
          identityCard: customers.identityCard,
          usualPaymentTerms: customers.usualPaymentTerms,
          zoneId: customers.zoneId,
          technicianId: customers.technicianId,
          fixedExchangeRate: customers.fixedExchangeRate,
        })
        .from(customers)
        .where(eq(customers.isActive, true))
        .orderBy(asc(customers.code)),
      db
        .select({
          id: customerProperties.id,
          customerId: customerProperties.customerId,
          name: customerProperties.name,
        })
        .from(customerProperties)
        .where(eq(customerProperties.isActive, true)),
      db
        .select({
          id: authorizedReceivers.id,
          customerId: authorizedReceivers.customerId,
          name: authorizedReceivers.name,
          documentId: authorizedReceivers.documentId,
          relationship: authorizedReceivers.relationship,
        })
        .from(authorizedReceivers)
        .where(and(eq(authorizedReceivers.isActive, true))),
      listProducts(catalogDeps(db), actor, { text: "" }),
      listCampaigns({ campaigns: drizzleCampaignRepository(db) }, actor),
      listAllZones({ zones: drizzleZoneRepository(db) }, actor),
      identityTechnicianLookup(db).listActive(),
      drizzleUserDirectory(db).list(),
    ]);

  const openCampaigns = campaigns.filter((campaign) => campaign.status === "open");
  // Reference prices per campaign, keyed by zone id ("" for the general price) and presentation id.
  const prices: Record<string, Record<string, Record<string, string>>> = {};
  for (const campaign of openCampaigns) {
    prices[campaign.id] = {};
    for (const zoneId of ["", ...zones.map((zone) => zone.id)]) {
      const sheet = await priceSheet(catalogDeps(db), actor, { campaignId: campaign.id, zoneId });
      prices[campaign.id]![zoneId] = Object.fromEntries(
        sheet.flatMap((row) => (row.price ? [[row.presentation.id, row.price]] : [])),
      );
    }
  }

  return {
    customers: customerRows.map((customer) => ({
      ...customer,
      properties: propertyRows.filter((property) => property.customerId === customer.id),
      receivers: receiverRows.filter((receiver) => receiver.customerId === customer.id),
    })),
    presentations: products.flatMap((product) =>
      product.presentations.map((presentation) => ({ ...presentation, productName: product.name })),
    ),
    campaigns: openCampaigns,
    /** Closed ones too: a note can take the campaign before its date's only while that one is open (D37). */
    allCampaigns: campaigns.map(({ id, season, year, startsOn, endsOn, status }) => ({
      id,
      season,
      year,
      startsOn,
      endsOn,
      status,
    })),
    technicians,
    /** Who can hand the product over: any active user, shown with their position. */
    staff: users.filter((user) => user.active).map(({ id, name, position }) => ({ id, name, position })),
    prices,
    /** Suggested for customers without their own rate; the official one first, if it is followed (D42). */
    currentRate: await rateInForce(actor, db),
    inventory: await inventoryOptions(db),
  };
}

/**
 * Where the product can come from and what each place holds of each lot (D54): the form offers the
 * lots of the chosen product there, the soonest to expire first.
 */
async function inventoryOptions(db: DbExecutor) {
  const reader = drizzleStockReader(db);
  const [settings, warehouses, warehouseStock, technicianStock] = await Promise.all([
    readInventorySettings(drizzleSettingsStore(db)),
    drizzleWarehouseRepository(db).list(),
    reader.warehouseStock({}),
    reader.technicianStock(),
  ]);
  return {
    startsOn: settings.startsOn,
    warehouses: warehouses
      .filter((warehouse) => warehouse.isActive)
      .map((warehouse) => ({
        id: warehouse.id,
        name: warehouse.name,
        keeperId: warehouse.keeper?.id ?? null,
      })),
    lots: [
      ...warehouseStock.map((row) => ({
        at: row.warehouse.id,
        presentationId: row.presentation.id,
        lot: row.lot,
        quantity: row.quantity,
      })),
      ...technicianStock.map((row) => ({
        at: `technician:${row.technician.id}`,
        presentationId: row.presentation.id,
        lot: row.lot,
        quantity: row.quantity,
      })),
    ],
  };
}

async function rateInForce(actor: Actor, db: DbExecutor): Promise<string | null> {
  const today = todayInBolivia();
  await followOfficialRateToday(today);
  return (await currentRate({ rates: drizzleDailyRateRepository(db) }, actor, today))?.rate ?? null;
}

/**
 * What the correction form offers (D69): the campaigns the note can go in, the one it has first, and
 * each one's reference price for its products in the customer's zone, so moving the note moves the
 * lines still at the suggested price, as the note form does (D37).
 */
export async function loadCorrectionOptions(
  actor: Actor,
  note: { noteDate: string; imported: unknown; customer: { id: string }; campaign: { id: string } },
) {
  assertCan(actor, "catalog.view");
  const db = getDb();
  const campaigns = await listCampaigns({ campaigns: drizzleCampaignRepository(db) }, actor);
  const current = campaigns.find((campaign) => campaign.id === note.campaign.id);
  // A note from a sheet stays in its sheet's campaign (D60).
  const others = note.imported
    ? []
    : noteCampaigns(campaigns, note.noteDate).filter(
        (choice) => choice.status === "open" && choice.id !== note.campaign.id,
      );
  const choices = [...(current ? [current] : []), ...others].map(({ id, season, year }) => ({
    id,
    season,
    year,
  }));

  const [customer] = await db
    .select({ zoneId: customers.zoneId })
    .from(customers)
    .where(eq(customers.id, note.customer.id));
  const prices: Record<string, Record<string, string>> = {};
  for (const choice of choices) {
    const priced = async (zoneId: string) =>
      (await priceSheet(catalogDeps(db), actor, { campaignId: choice.id, zoneId })).flatMap((row) =>
        row.price ? [[row.presentation.id, row.price] as const] : [],
      );
    // The zone's price where it has one, the general one otherwise.
    prices[choice.id] = Object.fromEntries([
      ...(await priced("")),
      ...(customer?.zoneId ? await priced(customer.zoneId) : []),
    ]);
  }
  return { campaigns: choices, prices };
}
