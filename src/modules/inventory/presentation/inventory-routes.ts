export const WAREHOUSES_PATH = "/warehouses";
export const NEW_WAREHOUSE_PATH = "/warehouses/new";

export function editWarehousePath(warehouseId: string): string {
  return `${WAREHOUSES_PATH}/${warehouseId}`;
}

export const STOCK_PATH = "/inventory";
export const KARDEX_PATH = "/inventory/kardex";

/** The kardex of a presentation in a warehouse. */
export function kardexPath(warehouseId: string, presentationId: string): string {
  return `${KARDEX_PATH}?warehouse=${warehouseId}&presentation=${presentationId}`;
}

export const COUNTS_PATH = "/inventory/counts";
export const NEW_COUNT_PATH = "/inventory/counts/new";

export function countPath(countId: string): string {
  return `${COUNTS_PATH}/${countId}`;
}

export const WITHDRAWALS_PATH = "/inventory/withdrawals";

/** The withdrawal form: product going out to a technician, or coming back. */
export function newWithdrawalPath(direction: "out" | "back"): string {
  return `${WITHDRAWALS_PATH}/new?direction=${direction}`;
}

export function withdrawalPath(withdrawalId: string): string {
  return `${WITHDRAWALS_PATH}/${withdrawalId}`;
}

export const TRANSFERS_PATH = "/inventory/transfers";
export const NEW_TRANSFER_PATH = "/inventory/transfers/new";

export function transferPath(transferId: string): string {
  return `${TRANSFERS_PATH}/${transferId}`;
}

export const PURCHASES_PATH = "/inventory/purchases";
export const NEW_PURCHASE_PATH = "/inventory/purchases/new";
export const SUPPLIERS_PATH = "/inventory/suppliers";
export const NEW_SUPPLIER_PATH = "/inventory/suppliers/new";

export function purchasePath(purchaseId: string): string {
  return `${PURCHASES_PATH}/${purchaseId}`;
}

export function editSupplierPath(supplierId: string): string {
  return `${SUPPLIERS_PATH}/${supplierId}`;
}

/** The stock page's "Bajo el mínimo" section, which the home page links to. */
export const BELOW_MINIMUM_ID = "bajo-el-minimo";
export const BELOW_MINIMUM_PATH = `${STOCK_PATH}#${BELOW_MINIMUM_ID}`;

/** What a technician holds, since when, and the notes that covered it (D44). */
export function technicianStockPath(technicianId: string): string {
  return `${STOCK_PATH}/technicians/${technicianId}`;
}
