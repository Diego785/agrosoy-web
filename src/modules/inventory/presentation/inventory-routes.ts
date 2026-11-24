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
