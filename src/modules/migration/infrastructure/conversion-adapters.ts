import { and, asc, eq, inArray, or } from "drizzle-orm";
import { campaigns } from "@/modules/campaigns/infrastructure/campaigns.table";
import {
  addPresentation,
  createProduct,
  savePrices,
  updateProduct,
} from "@/modules/catalog/application/catalog-use-cases";
import { catalogLookups } from "@/modules/catalog/infrastructure/catalog-lookups";
import {
  drizzlePriceRepository,
  drizzleProductRepository,
} from "@/modules/catalog/infrastructure/drizzle-catalog-repositories";
import { drizzleProductLineRepository } from "@/modules/catalog/infrastructure/drizzle-product-line-repository";
import { presentations, products } from "@/modules/catalog/infrastructure/catalog.tables";
import { linkCustomerName, registerCustomer } from "@/modules/customers/application/customer-use-cases";
import { customerAliases, customers } from "@/modules/customers/infrastructure/customers.tables";
import { drizzleCustomerRepository } from "@/modules/customers/infrastructure/drizzle-customer-repository";
import { drizzleZoneRepository } from "@/modules/customers/infrastructure/drizzle-zone-repository";
import { identityTechnicianLookup } from "@/modules/customers/infrastructure/identity-technician-lookup";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { ledgerEntries } from "@/modules/receivables/infrastructure/ledger.tables";
import { drizzleNoteRepository } from "@/modules/sales/infrastructure/drizzle-note-repository";
import { deliveryNotes } from "@/modules/sales/infrastructure/notes.tables";
import type { Actor } from "@/shared/application/actor";
import { Money } from "@/shared/domain/money";
import { DomainError } from "@/shared/domain/domain-error";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type {
  CustomerRegistry,
  ExistingProduct,
  GeneralPrices,
  ProductRegistry,
} from "../application/conversion-ports";
import type { ConversionDeps } from "../application/conversion";
import type { ProductListDeps } from "../application/product-list-import";
import type { SalesConversionDeps } from "../application/sales-conversion";
import { exceljsWorkbookReader } from "./exceljs-workbook-reader";
import { drizzleImportRepository } from "./drizzle-import-repository";

/**
 * Wires the conversion to the customers and catalog modules. Lookups read their tables; writes call
 * their use cases on behalf of `actor`, so permissions, validation and audit stay theirs.
 */
export function conversionDeps(executor: DbExecutor, actor: Actor): ConversionDeps {
  const audit = drizzleAuditTrail(executor);

  const customerRegistry: CustomerRegistry = {
    async findByKeys(keys) {
      if (keys.length === 0) return new Map();
      const fields = {
        id: customers.id,
        code: customers.code,
        name: customers.name,
        technicianId: customers.technicianId,
      };
      const [own, linked] = await Promise.all([
        executor
          .select({ ...fields, key: customers.comparisonName })
          .from(customers)
          .where(inArray(customers.comparisonName, keys)),
        executor
          .select({ ...fields, key: customerAliases.comparisonName })
          .from(customerAliases)
          .innerJoin(customers, eq(customers.id, customerAliases.customerId))
          .where(inArray(customerAliases.comparisonName, keys)),
      ]);
      return new Map([...linked, ...own].map(({ key, ...customer }) => [key, customer]));
    },
    candidates() {
      return executor
        .select({
          id: customers.id,
          code: customers.code,
          name: customers.name,
          technicianId: customers.technicianId,
        })
        .from(customers)
        .where(eq(customers.isActive, true))
        .orderBy(asc(customers.comparisonName));
    },
    async link({ customerId, name }) {
      await linkCustomerName({ customers: drizzleCustomerRepository(executor), audit }, actor, customerId, {
        name,
      });
    },
    register({ name, technicianId }) {
      return registerCustomer(
        {
          customers: drizzleCustomerRepository(executor),
          zones: drizzleZoneRepository(executor),
          technicians: identityTechnicianLookup(executor),
          audit,
        },
        actor,
        { name, technicianId: technicianId ?? "", exchangeRateKind: "daily" },
      );
    },
  };

  return {
    imports: drizzleImportRepository(executor),
    customers: customerRegistry,
    products: productRegistry(executor, actor),
    technicians: identityTechnicianLookup(executor),
    audit,
  };
}

/** Agrosoil's product list: the catalog's products and its general reference prices. */
export function productListDeps(executor: DbExecutor, actor: Actor): ProductListDeps {
  const audit = drizzleAuditTrail(executor);
  const prices: GeneralPrices = {
    save(campaignId, rows) {
      return savePrices(
        { prices: drizzlePriceRepository(executor), lookups: catalogLookups(executor), audit },
        actor,
        { campaignId, zoneId: "", prices: rows },
      );
    },
    async current(campaignId) {
      const rows = await drizzlePriceRepository(executor).list(campaignId, null);
      return new Map(rows.map((row) => [row.presentationId, row.price]));
    },
  };
  return { workbooks: exceljsWorkbookReader, products: productRegistry(executor, actor), prices, audit };
}

function productRegistry(executor: DbExecutor, actor: Actor): ProductRegistry {
  const catalogDeps = {
    products: drizzleProductRepository(executor),
    lines: drizzleProductLineRepository(executor),
    audit: drizzleAuditTrail(executor),
  };
  return {
    async activeLines() {
      return (await catalogDeps.lines.listAll())
        .filter((line) => line.isActive)
        .map(({ id, name }) => ({ id, name }));
    },
    async findByKeys(keys) {
      if (keys.length === 0) return new Map();
      const productRows = await executor
        .select({ id: products.id, name: products.name, key: products.comparisonName })
        .from(products)
        .where(inArray(products.comparisonName, keys));
      const presentationRows =
        productRows.length === 0
          ? []
          : await executor
              .select({
                productId: presentations.productId,
                id: presentations.id,
                code: presentations.code,
                content: presentations.content,
                unit: presentations.unit,
                saleUnit: presentations.saleUnit,
              })
              .from(presentations)
              // Deactivated presentations count too: adding them again would repeat them.
              .where(
                inArray(
                  presentations.productId,
                  productRows.map((row) => row.id),
                ),
              );
      return new Map(
        productRows.map((row): [string, ExistingProduct] => [
          row.key,
          {
            id: row.id,
            name: row.name,
            presentations: presentationRows
              .filter((presentation) => presentation.productId === row.id)
              .map(({ id, code, content, unit, saleUnit }) => ({ id, code, content, unit, saleUnit })),
          },
        ]),
      );
    },
    async findByCodes(codes) {
      if (codes.length === 0) return new Map();
      const rows = await executor
        .select({
          id: presentations.id,
          code: presentations.code,
          content: presentations.content,
          unit: presentations.unit,
          saleUnit: presentations.saleUnit,
          productId: products.id,
          productKey: products.comparisonName,
          productName: products.name,
        })
        .from(presentations)
        .innerJoin(products, eq(products.id, presentations.productId))
        .where(inArray(presentations.code, codes));
      return new Map(rows.map((row) => [row.code, row]));
    },
    create(input) {
      return createProduct(catalogDeps, actor, input);
    },
    async addPresentation(productId, presentation) {
      await addPresentation(catalogDeps, actor, productId, presentation);
    },
    async rename(productId, name) {
      const product = await catalogDeps.products.findById(productId);
      if (!product) throw new DomainError("NOT_FOUND", { entity: "product", id: productId });
      await updateProduct(catalogDeps, actor, productId, { name, line: product.line.id });
    },
  };
}

/** The sales conversion: sheet data, the converted customers and products, and the sales ledger. */
export function salesConversionDeps(executor: DbExecutor, actor: Actor): SalesConversionDeps {
  const base = conversionDeps(executor, actor);
  return {
    imports: base.imports,
    customers: base.customers,
    products: base.products,
    technicians: base.technicians,
    campaigns: {
      async find(id) {
        const [row] = await executor
          .select({ id: campaigns.id, status: campaigns.status })
          .from(campaigns)
          .where(eq(campaigns.id, id));
        return row;
      },
    },
    notes: drizzleNoteRepository(executor),
    ledger: drizzleLedgerRepository(executor),
    converted: {
      async entries(batchId) {
        const importedNotes = executor
          .select({ id: deliveryNotes.id })
          .from(deliveryNotes)
          .where(eq(deliveryNotes.importBatchId, batchId));
        const rows = await executor
          .select({
            customerId: ledgerEntries.customerId,
            kind: ledgerEntries.kind,
            amount: ledgerEntries.amount,
            reversesEntryId: ledgerEntries.reversesEntryId,
            createdAt: ledgerEntries.createdAt,
          })
          .from(ledgerEntries)
          .where(
            or(
              and(eq(ledgerEntries.sourceType, "import_batch"), eq(ledgerEntries.sourceId, batchId)),
              and(
                eq(ledgerEntries.sourceType, "delivery_note"),
                inArray(ledgerEntries.sourceId, importedNotes),
              ),
            ),
          );
        return rows.map(({ reversesEntryId, ...row }) => ({
          ...row,
          amount: Money.parse(row.amount),
          isReversal: reversesEntryId !== null,
        }));
      },
    },
    audit: base.audit,
    today: () => todayInBolivia(),
  };
}
