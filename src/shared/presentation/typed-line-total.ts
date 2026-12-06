import { Money } from "@/shared/domain/money";
import { Quantity } from "@/shared/domain/quantity";
import { UnitPrice } from "@/shared/domain/unit-price";

/**
 * Quantity × unit price as a form holds them while typing, "2,5" and "7.8833" included; zero until
 * both read as numbers. A unit price keeps four decimals, so it never goes through `Money.parse`.
 */
export function typedLineTotal(quantity: string | undefined, unitPrice: string | undefined): Money {
  try {
    return Quantity.parse((quantity || "0").replace(",", ".")).times(
      UnitPrice.parse((unitPrice || "0").replace(",", ".")),
    );
  } catch {
    return Money.zero();
  }
}
