import { cleanText, normalizeForComparison } from "@/shared/domain/text";

/**
 * A place that holds stock (M8): Cuatro Cañadas and San Pedro are the large ones, San Pablo and
 * Chiquitos small ones; administration adds more, such as Yapacaní, without code (proposal, M8).
 * Its keeper answers for its stock, receives its transfers and confirms its withdrawals.
 */
export type WarehouseRecord = {
  name: string;
  comparisonName: string;
  zoneId: string | null;
  keeperId: string | null;
};

export function warehouseRecord(input: {
  name: string;
  zoneId?: string | null;
  keeperId?: string | null;
}): WarehouseRecord {
  const name = cleanText(input.name);
  return {
    name,
    comparisonName: normalizeForComparison(name),
    zoneId: input.zoneId || null,
    keeperId: input.keeperId || null,
  };
}
