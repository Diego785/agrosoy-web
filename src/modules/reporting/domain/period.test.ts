import { describe, expect, it } from "vitest";
import { periodStart } from "./period";

describe("periodStart", () => {
  it("keeps the day", () => {
    expect(periodStart("2026-12-02", "day")).toBe("2026-12-02");
  });

  it("goes back to the Monday of the week", () => {
    expect(periodStart("2026-11-30", "week")).toBe("2026-11-30");
    expect(periodStart("2026-12-02", "week")).toBe("2026-11-30");
    expect(periodStart("2026-12-06", "week")).toBe("2026-11-30");
    // A week that starts in the previous month and year.
    expect(periodStart("2027-01-01", "week")).toBe("2026-12-28");
  });

  it("goes back to the first of the month", () => {
    expect(periodStart("2026-11-30", "month")).toBe("2026-11-01");
  });
});
