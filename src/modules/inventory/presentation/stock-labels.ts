import {
  contentLabel,
  priceUnitLabel,
  quantityUnitLabel,
} from "@/modules/catalog/presentation/catalog-labels";
import { formatQuantity } from "@/shared/presentation/format";
import type { StockPresentation } from "../application/inventory-ports";
import type { ExpiryStatus, StockMovementKind } from "../domain/stock";

export const MOVEMENT_KIND_LABELS: Record<StockMovementKind, string> = {
  opening: "Stock inicial",
  purchase_receipt: "Compra",
  delivery: "Entrega",
  return: "Devolución",
  transfer_out: "Traspaso enviado",
  transfer_in: "Traspaso recibido",
  withdrawal: "Retiro",
  withdrawal_return: "Devolución de retiro",
  count_adjustment: "Ajuste de conteo",
};

export const EXPIRY_LABELS: Record<ExpiryStatus, string> = {
  expired: "Vencido",
  "30": "Vence en 30 días",
  "60": "Vence en 60 días",
  "90": "Vence en 90 días",
};

/** "Fulvin 40-22 · 20 L" */
export function stockPresentationLabel(presentation: StockPresentation): string {
  return `${presentation.productName} · ${contentLabel(presentation)}`;
}

/** "200 litros" or "12 envases": stock counts in the presentation's sale unit, as notes do (D52). */
export function stockQuantityLabel(presentation: StockPresentation, quantity: string): string {
  const shown = formatQuantity(quantity);
  return `${shown} ${shown === "1" ? priceUnitLabel(presentation) : quantityUnitLabel(presentation)}`;
}
