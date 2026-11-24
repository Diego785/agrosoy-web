import { describe, expect, it } from "vitest";
import { Quantity } from "@/shared/domain/quantity";
import {
  daysBetween,
  expiryStatus,
  isExpired,
  lotRecord,
  movesStock,
  stockPosting,
  stockReversalsOf,
  type StockMovement,
} from "./stock";

const source = { type: "stock_count", id: "count-1" } as const;
const at = { warehouseId: "cuatro-canadas" };

describe("lots", () => {
  it("writes a code one way, and calls an unknown one S/L", () => {
    expect(lotRecord({ presentationId: "p", code: " ab 12-3 ", expiresOn: "2027-06-30" })).toEqual({
      presentationId: "p",
      code: "AB 12-3",
      comparisonCode: "AB123",
      expiresOn: "2027-06-30",
    });
    expect(lotRecord({ presentationId: "p", code: "", expiresOn: "" })).toMatchObject({
      code: "S/L",
      expiresOn: null,
    });
  });

  it("is expired the day after its expiry", () => {
    expect(isExpired({ expiresOn: "2026-11-23" }, "2026-11-23")).toBe(false);
    expect(isExpired({ expiresOn: "2026-11-23" }, "2026-11-24")).toBe(true);
    expect(isExpired({ expiresOn: null }, "2030-01-01")).toBe(false);
  });
});

describe("stock movements (M8)", () => {
  const base = { location: at, lotId: "lot", date: "2026-11-24", source };

  it("signs each movement by the way its kind goes", () => {
    const delivery = stockPosting({
      ...base,
      kind: "delivery",
      quantity: Quantity.parse("5"),
      direction: "out",
    });
    expect(delivery.quantity.toDecimalString()).toBe("-5.000");
    const adjustment = stockPosting({
      ...base,
      kind: "count_adjustment",
      quantity: Quantity.parse("2"),
      direction: "in",
    });
    expect(adjustment.quantity.toDecimalString()).toBe("2.000");
  });

  it("refuses a kind going the wrong way, or nothing at all", () => {
    expect(() =>
      stockPosting({ ...base, kind: "delivery", quantity: Quantity.parse("5"), direction: "in" }),
    ).toThrow();
    expect(() =>
      stockPosting({ ...base, kind: "opening", quantity: Quantity.parse("5"), direction: "out" }),
    ).toThrow();
    expect(() =>
      stockPosting({ ...base, kind: "opening", quantity: Quantity.zero(), direction: "in" }),
    ).toThrow();
  });

  it("cancels a document's movements once, dated the day of the void", () => {
    const movements: StockMovement[] = [
      { ...base, id: "m1", kind: "withdrawal", quantity: Quantity.parse("-3"), reversesMovementId: null },
      {
        ...base,
        id: "m2",
        location: { technicianId: "favio" },
        kind: "withdrawal",
        quantity: Quantity.parse("3"),
        reversesMovementId: null,
      },
    ];
    const reversals = stockReversalsOf(movements, "2026-11-25");
    expect(
      reversals.map((posting) => [
        posting.reversesMovementId,
        posting.quantity.toDecimalString(),
        posting.date,
      ]),
    ).toEqual([
      ["m1", "3.000", "2026-11-25"],
      ["m2", "-3.000", "2026-11-25"],
    ]);
    const done = reversals.map((posting, index) => ({ ...posting, id: `r${index}` }));
    expect(stockReversalsOf([...movements, ...done], "2026-11-26")).toEqual([]);
  });

  it("moves stock only from the day inventory starts (D51)", () => {
    expect(movesStock("2026-11-30", null)).toBe(false);
    expect(movesStock("2026-11-29", "2026-11-30")).toBe(false);
    expect(movesStock("2026-11-30", "2026-11-30")).toBe(true);
  });
});

describe("expiry alerts (proposal, section 8)", () => {
  it("counts whole days, and sorts each lot into 30, 60 or 90 days, or expired", () => {
    expect(daysBetween("2026-11-24", "2027-02-22")).toBe(90);
    expect(daysBetween("2026-11-24", "2026-11-23")).toBe(-1);
    expect(expiryStatus("2026-11-23", "2026-11-24")).toBe("expired");
    expect(expiryStatus("2026-11-24", "2026-11-24")).toBe("30");
    expect(expiryStatus("2026-12-24", "2026-11-24")).toBe("30");
    expect(expiryStatus("2027-01-23", "2026-11-24")).toBe("60");
    expect(expiryStatus("2027-02-22", "2026-11-24")).toBe("90");
    expect(expiryStatus("2027-02-23", "2026-11-24")).toBeNull();
    expect(expiryStatus(null, "2026-11-24")).toBeNull();
  });
});
