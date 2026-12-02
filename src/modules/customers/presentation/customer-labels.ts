import { customerIdentification, type CustomerIdentification } from "../domain/customer";

type Identified = { taxId: string | null; identityCard: string | null };

/** "NIT 1023456028" or "CI 4567890", as screens and the statement show it under the name (D59). */
export function identificationText(id: CustomerIdentification | null): string | null {
  return id && `${id.kind === "nit" ? "NIT" : "CI"} ${id.number}`;
}

export function customerIdText(customer: Identified): string | null {
  return identificationText(customerIdentification(customer));
}

/** The blank a printed form fills: "NIT:" or "C.I.:", or the paper form's "NIT o C.I.:" with neither. */
export function customerIdBlank(customer: Identified): { label: string; value: string | null } {
  const id = customerIdentification(customer);
  if (!id) return { label: "NIT o C.I.:", value: null };
  return { label: id.kind === "nit" ? "NIT:" : "C.I.:", value: id.number };
}
