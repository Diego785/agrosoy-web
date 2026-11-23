import { boolean, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { zones } from "@/modules/customers/infrastructure/customers.tables";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import { id, timestamps } from "@/shared/infrastructure/db/columns";

export const WAREHOUSE_NAME_KEY = "warehouses_comparison_name_key";

/** Places that hold stock, configured by administration (M8). */
export const warehouses = pgTable(
  "warehouses",
  {
    id: id(),
    name: text().notNull(),
    comparisonName: text().notNull(),
    zoneId: uuid().references(() => zones.id),
    /** Answers for the stock, receives transfers and confirms withdrawals (D44). */
    keeperId: uuid().references(() => users.id),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [uniqueIndex(WAREHOUSE_NAME_KEY).on(table.comparisonName)],
);
