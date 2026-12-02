import { describe, expect, it } from "vitest";
import { Quantity } from "@/shared/domain/quantity";
import { countDifferences, countPostings } from "./count";

const q = (value: string) => Quantity.parse(value);

describe("counts (proposal, section 7)", () => {
  it("takes counted minus held per lot, a lot nobody counted as none, and drops the ones that match", () => {
    const differences = countDifferences([
      { lotId: "match", counted: q("10"), system: q("10") },
      { lotId: "short", counted: q("7"), system: q("10") },
      { lotId: "missed", counted: null, system: q("4") },
      { lotId: "found", counted: q("3"), system: null },
    ]);
    expect(differences.map((line) => [line.lotId, line.difference.toDecimalString()])).toEqual([
      ["short", "-3.000"],
      ["missed", "-4.000"],
      ["found", "3.000"],
    ]);
  });

  it("writes what a warehouse's first count found as opening stock, and adjusts the rest (D51)", () => {
    const differences = [
      { lotId: "a", difference: q("12") },
      { lotId: "b", difference: q("-2") },
    ];
    const posted = (isOpening: boolean) =>
      countPostings({ countId: "c", warehouseId: "w", date: "2026-11-30", isOpening, differences }).map(
        (posting) => [posting.kind, posting.quantity.toDecimalString()],
      );
    expect(posted(true)).toEqual([
      ["opening", "12.000"],
      ["count_adjustment", "-2.000"],
    ]);
    expect(posted(false)).toEqual([
      ["count_adjustment", "12.000"],
      ["count_adjustment", "-2.000"],
    ]);
  });
});
