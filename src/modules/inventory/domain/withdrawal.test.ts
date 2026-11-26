import { describe, expect, it } from "vitest";
import { Quantity } from "@/shared/domain/quantity";
import { heldSince } from "./withdrawal";

const move = (lotId: string, date: string, quantity: string) => ({
  lotId,
  date,
  quantity: Quantity.parse(quantity),
});

describe("heldSince (D44)", () => {
  it("counts from the day a lot's holding last rose from zero, and leaves out lots back at zero", () => {
    const held = heldSince([
      move("a", "2026-11-01", "10"),
      move("a", "2026-11-03", "-4"),
      move("b", "2026-11-02", "5"),
      move("b", "2026-11-04", "-5"),
      move("a", "2026-11-05", "-6"),
      move("a", "2026-11-10", "3"),
      move("a", "2026-11-12", "2"),
    ]);
    expect([...held].map(([lotId, row]) => [lotId, row.quantity.toDecimalString(), row.since])).toEqual([
      ["a", "5.000", "2026-11-10"],
    ]);
  });
});
