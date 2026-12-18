import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { productLineRecord } from "../domain/product-line";
import type { ProductLineRepository, ProductLineView } from "./catalog-ports";
import { productLineIdSchema, productLineSchema } from "./catalog-schemas";

export type ProductLineDeps = { lines: ProductLineRepository; audit: AuditTrail };

/** Every line, deactivated ones included, for the lines page and the product filter. */
export async function listProductLines(
  deps: Pick<ProductLineDeps, "lines">,
  actor: Actor,
): Promise<ProductLineView[]> {
  assertCan(actor, "catalog.view");
  return deps.lines.listAll();
}

/** The lines a product can take: the active ones, and the one it already has. */
export async function productLineOptions(
  deps: Pick<ProductLineDeps, "lines">,
  actor: Actor,
  keepId: string | null = null,
): Promise<ProductLineView[]> {
  assertCan(actor, "catalog.manage");
  return (await deps.lines.listAll()).filter((line) => line.isActive || line.id === keepId);
}

export async function createProductLine(
  deps: ProductLineDeps,
  actor: Actor,
  input: unknown,
): Promise<{ id: string }> {
  assertCan(actor, "catalog.manage");
  const { name, isAgrochemical } = validateInput(productLineSchema, input);
  const record = productLineRecord(name, isAgrochemical);
  const created = await deps.lines.insert(record);
  await deps.audit.record({
    actorId: actor.id,
    action: "catalog.create_line",
    entityType: "product_line",
    entityId: created.id,
    payload: { name: record.name, isAgrochemical },
  });
  return created;
}

/** Products point at their line, so they all show the new name, and the reports follow the mark. */
export async function updateProductLine(
  deps: ProductLineDeps,
  actor: Actor,
  lineId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "catalog.manage");
  const line = await findLine(deps.lines, lineId);
  const { name, isAgrochemical } = validateInput(productLineSchema, input);
  const record = productLineRecord(name, isAgrochemical);
  if (record.name === line.name && isAgrochemical === line.isAgrochemical) return;

  await deps.lines.update(line.id, record);
  await deps.audit.record({
    actorId: actor.id,
    action: "catalog.update_line",
    entityType: "product_line",
    entityId: line.id,
    payload: {
      name: record.name,
      previousName: line.name,
      isAgrochemical,
      previousIsAgrochemical: line.isAgrochemical,
    },
  });
}

/** Lines are deactivated, never deleted: they stop being offered, and their products keep them. */
export async function setProductLineActive(
  deps: ProductLineDeps,
  actor: Actor,
  lineId: unknown,
  isActive: boolean,
): Promise<void> {
  assertCan(actor, "catalog.manage");
  const line = await findLine(deps.lines, lineId);
  if (line.isActive === isActive) return;

  await deps.lines.setActive(line.id, isActive);
  await deps.audit.record({
    actorId: actor.id,
    action: isActive ? "catalog.reactivate_line" : "catalog.deactivate_line",
    entityType: "product_line",
    entityId: line.id,
    payload: { name: line.name },
  });
}

async function findLine(lines: ProductLineRepository, lineId: unknown) {
  const id = validateInput(productLineIdSchema, lineId);
  const line = await lines.find(id);
  if (!line) throw new DomainError("NOT_FOUND", { entity: "product_line", id });
  return line;
}
