import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";
import { productLines } from "@/modules/catalog/infrastructure/catalog.tables";
import { testDb } from "./test-database";

// Each test starts from empty tables, but for the two product lines. Migrations live in the "drizzle" schema and are kept.
beforeEach(async () => {
  const { rows } = await testDb.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (rows.length === 0) return;
  const tables = rows.map(({ tablename }) => `"${tablename}"`).join(", ");
  await testDb.execute(sql.raw(`truncate ${tables} restart identity cascade`));
  // Part of every database since its migration (D70). On a slow machine a hook that timed out may
  // still be running and add them first.
  await testDb
    .insert(productLines)
    .values([
      { id: "agrochemicals", name: "Agroquímicos", comparisonName: "agroquimicos", isAgrochemical: true },
      { id: "fertilizers", name: "Fertilizantes", comparisonName: "fertilizantes" },
    ])
    .onConflictDoNothing();
});

afterAll(async () => {
  await testDb.$client.end();
});
