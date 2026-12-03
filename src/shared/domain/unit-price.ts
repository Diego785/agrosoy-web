import { formatScaled, parseScaled } from "./decimal-text";
import { DomainError } from "./domain-error";
import type { Money } from "./money";
import type { Quantity } from "./quantity";
import { divideRoundingHalfUp } from "./rounding";

const DECIMALS = 4;

/**
 * A note line's price per sale unit, in US dollars with up to four decimals (D60): Agrosoil's sheets
 * keep prices like 7.8833 so that totals come out right. Held as integer ten-thousandths to match
 * Postgres `numeric(14,4)`; a line total still rounds to the cent (`Quantity.times`).
 */
export class UnitPrice {
  private constructor(readonly tenThousandths: bigint) {}

  static parse(value: string): UnitPrice {
    const scaled = parseScaled(value, DECIMALS);
    if (scaled === undefined) {
      throw new DomainError("INVALID_AMOUNT", { value });
    }
    return new UnitPrice(scaled);
  }

  /** A price sheet's price: campaign reference prices keep cents. */
  static fromMoney(amount: Money): UnitPrice {
    return new UnitPrice(amount.cents * 100n);
  }

  /**
   * What each unit cost on average: a total over its quantity, rounded half up to four decimals, as
   * purchases are compared (report 13). 3 units for US$ 10.00 cost 3.3333 each.
   */
  static average(total: Money, quantity: Quantity): UnitPrice {
    if (quantity.isZero()) throw new RangeError("No average price of a zero quantity");
    // Cents are 10² per dollar and thousandths 10³ per unit; the result is 10⁴ per dollar.
    return new UnitPrice(divideRoundingHalfUp(total.cents * 100_000n, quantity.thousandths));
  }

  static zero(): UnitPrice {
    return new UnitPrice(0n);
  }

  isZero(): boolean {
    return this.tenThousandths === 0n;
  }

  isPositive(): boolean {
    return this.tenThousandths > 0n;
  }

  isNegative(): boolean {
    return this.tenThousandths < 0n;
  }

  equals(other: UnitPrice): boolean {
    return this.tenThousandths === other.tenThousandths;
  }

  /** "7.8833" */
  toDecimalString(): string {
    return formatScaled(this.tenThousandths, DECIMALS);
  }
}
