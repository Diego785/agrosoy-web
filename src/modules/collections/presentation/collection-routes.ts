export const PAYMENTS_PATH = "/payments";
export const NEW_PAYMENT_PATH = "/payments/new";
export const CHARGES_PATH = "/payments/charges";
export const NEW_CHARGE_PATH = "/payments/charges/new";
export const DISCOUNTS_PATH = "/payments/discounts";
export const NEW_DISCOUNT_PATH = "/payments/discounts/new";
export const OPENING_BALANCES_PATH = "/payments/opening-balances";
export const NEW_OPENING_BALANCE_PATH = "/payments/opening-balances/new";
export const INTEREST_PATH = "/payments/interest";

export function paymentPath(id: string): string {
  return `${PAYMENTS_PATH}/${id}`;
}

/** The photo of the payment's proof; the address changes with each photo (D67). */
export function paymentProofPath(paymentId: string, photoId: string): string {
  return `${paymentPath(paymentId)}/proof?v=${photoId}`;
}

export function receiptPdfPath(paymentId: string): string {
  return `${paymentPath(paymentId)}/pdf`;
}

/** The discount form for one customer, with what they owe loaded (D49). */
export function newDiscountPath(customerId: string): string {
  return `${NEW_DISCOUNT_PATH}?customer=${customerId}`;
}

/** The payment form for one customer, with their balances and notes loaded. */
export function newPaymentPath(customerId: string): string {
  return `${NEW_PAYMENT_PATH}?customer=${customerId}`;
}

/** The payment form for a customer in legal collection, set to pay that debt (D74). */
export function newLegalPaymentPath(customerId: string): string {
  return `${newPaymentPath(customerId)}&target=legal`;
}
