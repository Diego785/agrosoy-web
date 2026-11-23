export const WAREHOUSES_PATH = "/warehouses";
export const NEW_WAREHOUSE_PATH = "/warehouses/new";

export function editWarehousePath(warehouseId: string): string {
  return `${WAREHOUSES_PATH}/${warehouseId}`;
}
