import { cleanText, normalizeForComparison } from "@/shared/domain/text";

/**
 * What groups the products. Administration keeps the list (D70); the mark decides what "Ventas sin
 * agroquímicos" leaves out of the technicians' reports.
 */
export type ProductLine = { id: string; name: string; isAgrochemical: boolean };

/**
 * The lines every database starts with. Their ids are words because they were the products' own
 * values before the list existed, and Agrosoil's product list is still read into them.
 */
export type StartingLineId = "agrochemicals" | "fertilizers";

export type ProductLineRecord = { name: string; comparisonName: string; isAgrochemical: boolean };

export function productLineRecord(name: string, isAgrochemical: boolean): ProductLineRecord {
  const cleaned = cleanText(name);
  return { name: cleaned, comparisonName: normalizeForComparison(cleaned), isAgrochemical };
}
