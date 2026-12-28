import "server-only";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { legalPayments } from "@/modules/legal-collection/application/legal-payments";
import { legalDeps } from "@/modules/legal-collection/presentation/legal-deps";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { drizzleDocumentCounter } from "@/shared/infrastructure/db/document-counters";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { CollectionDeps } from "../application/collection-use-cases";
import type { LateInterestDeps } from "../application/late-interest";
import type { PaymentProofDeps } from "../application/payment-proof";
import { collectionLookups } from "../infrastructure/collection-lookups";
import {
  drizzleChargeRepository,
  drizzleDailyRateRepository,
  drizzleOpeningBalanceRepository,
  drizzlePaymentRepository,
} from "../infrastructure/drizzle-collection-repositories";
import { drizzleLateInterestRepository } from "../infrastructure/drizzle-late-interest-repository";

/** Composition root of the module: the use cases' ports bound to Postgres. */
export function collectionDeps(executor: DbExecutor): CollectionDeps {
  return {
    payments: drizzlePaymentRepository(executor),
    charges: drizzleChargeRepository(executor),
    openingBalances: drizzleOpeningBalanceRepository(executor),
    rates: drizzleDailyRateRepository(executor),
    settings: drizzleSettingsStore(executor),
    receipts: drizzleDocumentCounter(executor, "receipt"),
    ledger: drizzleLedgerRepository(executor),
    lookups: collectionLookups(executor),
    legal: legalPayments(legalDeps(executor)),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}

/** Late-payment interest (D38): its proposals and the charges they become. */
export function lateInterestDeps(executor: DbExecutor): LateInterestDeps {
  return {
    interest: drizzleLateInterestRepository(executor),
    charges: drizzleChargeRepository(executor),
    ledger: drizzleLedgerRepository(executor),
    settings: drizzleSettingsStore(executor),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}

/** The payment proof's photo (D67): the payment it belongs to and the files table. */
export function paymentProofDeps(executor: DbExecutor): PaymentProofDeps {
  return {
    payments: drizzlePaymentRepository(executor),
    files: drizzleFileStore(executor),
    audit: drizzleAuditTrail(executor),
  };
}
