import { asc, count, desc, eq } from "drizzle-orm";
import { DomainError } from "@/shared/domain/domain-error";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { violatedUniqueConstraint } from "@/shared/infrastructure/db/postgres-errors";
import type { ProductLineRepository } from "../application/catalog-ports";
import { PRODUCT_LINE_NAME_KEY, productLines, products } from "./catalog.tables";

function uniqueName<T>(write: () => Promise<T>): Promise<T> {
  return write().catch((error: unknown) => {
    if (violatedUniqueConstraint(error) === PRODUCT_LINE_NAME_KEY) {
      throw new DomainError("DUPLICATE", { field: "name" });
    }
    throw error;
  });
}

export function drizzleProductLineRepository(executor: DbExecutor): ProductLineRepository {
  const line = {
    id: productLines.id,
    name: productLines.name,
    isAgrochemical: productLines.isAgrochemical,
    isActive: productLines.isActive,
  };
  return {
    listAll() {
      return executor
        .select({ ...line, productCount: count(products.id) })
        .from(productLines)
        .leftJoin(products, eq(products.line, productLines.id))
        .groupBy(productLines.id)
        .orderBy(desc(productLines.isActive), asc(productLines.comparisonName));
    },

    async find(id) {
      const [row] = await executor.select(line).from(productLines).where(eq(productLines.id, id));
      return row;
    },

    async insert(record) {
      const [row] = await uniqueName(() =>
        executor.insert(productLines).values(record).returning({ id: productLines.id }),
      );
      if (!row) throw new Error("Insert returned no product line");
      return row;
    },

    async update(id, record) {
      const rows = await uniqueName(() =>
        executor
          .update(productLines)
          .set(record)
          .where(eq(productLines.id, id))
          .returning({ id: productLines.id }),
      );
      if (rows.length === 0) throw new DomainError("NOT_FOUND", { entity: "product_line", id });
    },

    async setActive(id, isActive) {
      const rows = await executor
        .update(productLines)
        .set({ isActive })
        .where(eq(productLines.id, id))
        .returning({ id: productLines.id });
      if (rows.length === 0) throw new DomainError("NOT_FOUND", { entity: "product_line", id });
    },
  };
}
