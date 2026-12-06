export const LEGAL_CASES_PATH = "/payments/legal";
export const NEW_LEGAL_CASE_PATH = "/payments/legal/new";

export function legalCasePath(id: string): string {
  return `${LEGAL_CASES_PATH}/${id}`;
}

/** The form to open a case for one customer, with the campaigns they owe in loaded. */
export function newLegalCasePath(customerId: string): string {
  return `${NEW_LEGAL_CASE_PATH}?customer=${customerId}`;
}

/** The PDF of the agreement's payment plan. */
export function paymentPlanPdfPath(caseId: string): string {
  return `${legalCasePath(caseId)}/plan`;
}

/** The photo of the memorial; the address changes with each photo (D67). */
export function memorialPhotoPath(caseId: string, photoId: string): string {
  return `${legalCasePath(caseId)}/memorial?v=${photoId}`;
}
