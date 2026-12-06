import "server-only";
import { drizzleStockMinimumRepository } from "@/modules/inventory/infrastructure/drizzle-minimum-repository";
import { drizzleStockReader } from "@/modules/inventory/infrastructure/drizzle-stock-reader";
import { drizzleTransferRepository } from "@/modules/inventory/infrastructure/drizzle-transfer-repository";
import { drizzleWarehouseRepository } from "@/modules/inventory/infrastructure/drizzle-warehouse-repository";
import { legalDeps } from "@/modules/legal-collection/presentation/legal-deps";
import { statementDeps } from "@/modules/receivables/presentation/statement-deps";
import { getEnv } from "@/shared/config/env";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import type { NotificationDeps } from "../application/notification-ports";
import { drizzleEmailLog } from "../infrastructure/drizzle-email-log";
import { drizzleRecipientDirectory } from "../infrastructure/drizzle-recipient-directory";
import { smtpMailerFromEnv } from "../infrastructure/smtp-mailer";
import { digestRenderer } from "./digest-email";

/** Composition root of notifications: Postgres, the SMTP account in `.env`, links to this server. */
export function notificationDeps(): NotificationDeps {
  const db = getDb();
  return {
    recipients: drizzleRecipientDirectory(db),
    mailer: smtpMailerFromEnv(),
    log: drizzleEmailLog(db),
    render: digestRenderer(getEnv().BETTER_AUTH_URL),
    inventory: {
      warehouses: drizzleWarehouseRepository(db),
      reader: drizzleStockReader(db),
      minimums: drizzleStockMinimumRepository(db),
      transfers: drizzleTransferRepository(db),
    },
    statements: statementDeps(),
    legal: legalDeps(db),
    today: () => todayInBolivia(),
  };
}
