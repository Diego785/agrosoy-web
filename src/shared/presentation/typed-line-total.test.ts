import { describe, expect, it } from "vitest";
import { typedLineTotal } from "./typed-line-total";

describe("typedLineTotal", () => {
  it("multiplies by a unit price stored with four decimals", () => {
    expect(typedLineTotal("10", "7.8000").toDecimalString()).toBe("78.00");
    expect(typedLineTotal("3", "7.8833").toDecimalString()).toBe("23.65");
  });

  it("reads a decimal comma as typed", () => {
    expect(typedLineTotal("2,5", "41,00").toDecimalString()).toBe("102.50");
  });

  it("is zero until both read as numbers", () => {
    expect(typedLineTotal("", "7.8000").isZero()).toBe(true);
    expect(typedLineTotal(undefined, undefined).isZero()).toBe(true);
    expect(typedLineTotal("10", "7.").isZero()).toBe(true);
    expect(typedLineTotal("10", "abc").isZero()).toBe(true);
  });
});
