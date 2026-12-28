import "server-only";
import { drizzleChargeRepository } from "@/modules/collections/infrastructure/drizzle-collection-repositories";
import { drizzleLateInterestRepository } from "@/modules/collections/infrastructure/drizzle-late-interest-repository";
import { drizzleFileStore } from "@/modules/files/infrastructure/drizzle-file-store";
import { drizzleLedgerRepository } from "@/modules/receivables/infrastructure/drizzle-ledger-repository";
import { drizzleAuditTrail } from "@/shared/infrastructure/audit/drizzle-audit-trail";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { drizzleSettingsStore } from "@/shared/infrastructure/db/app-settings";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { LegalDeps } from "../application/legal-use-cases";
import type { MemorialPhotoDeps } from "../application/memorial-photo";
import { drizzleLegalCaseRepository, drizzleLegalLookups } from "../infrastructure/drizzle-legal-repository";

/** Composition root of legal collection (D74): its ports bound to Postgres. */
export function legalDeps(executor: DbExecutor): LegalDeps {
  return {
    cases: drizzleLegalCaseRepository(executor),
    lookups: drizzleLegalLookups(executor),
    charges: drizzleChargeRepository(executor),
    ledger: drizzleLedgerRepository(executor),
    decisions: drizzleLateInterestRepository(executor),
    settings: drizzleSettingsStore(executor),
    audit: drizzleAuditTrail(executor),
    today: () => todayInBolivia(),
  };
}

export function memorialPhotoDeps(executor: DbExecutor): MemorialPhotoDeps {
  return {
    cases: drizzleLegalCaseRepository(executor),
    files: drizzleFileStore(executor),
    audit: drizzleAuditTrail(executor),
  };
}
