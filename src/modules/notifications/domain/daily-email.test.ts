import { describe, expect, it } from "vitest";
import { isDailyEmailDue, isEmptyDigest } from "./daily-email";

describe("isDailyEmailDue", () => {
  it("opens at 7:00 in Bolivia (11:00 UTC) and stays open until midnight", () => {
    expect(isDailyEmailDue(new Date("2026-12-02T10:59:00Z"))).toBe(false);
    expect(isDailyEmailDue(new Date("2026-12-02T11:00:00Z"))).toBe(true);
    // 23:30 in Bolivia is already the next day in UTC.
    expect(isDailyEmailDue(new Date("2026-12-03T03:30:00Z"))).toBe(true);
    // 00:30 in Bolivia.
    expect(isDailyEmailDue(new Date("2026-12-03T04:30:00Z"))).toBe(false);
  });
});

describe("isEmptyDigest", () => {
  const empty = {
    expiringLots: [],
    belowMinimum: [],
    transfersToReceive: [],
    lateTransfers: [],
    overdueCustomers: [],
    legalInstallments: [],
  };

  it("is empty only when nothing waits", () => {
    expect(isEmptyDigest(empty)).toBe(true);
    expect(isEmptyDigest({ ...empty, overdueCustomers: [{ id: "c", name: "Tito", overdue: "10.00" }] })).toBe(
      false,
    );
  });
});
