import { describe, expect, it } from "vitest";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { bolivianBalance, type RatedEntry } from "./bolivian-balance";

const rate = (value: string) => ExchangeRate.parse(value);
const inForce = rate("12.07");

const entry = (kind: RatedEntry["kind"], amount: string, over: Partial<RatedEntry> = {}): RatedEntry => ({
  campaignId: "winter",
  kind,
  amount: Money.parse(amount),
  isInterest: false,
  noteId: null,
  paidNoteId: null,
  rate: null,
  ...over,
});
const note = (id: string, amount: string, value: string | null, over: Partial<RatedEntry> = {}) =>
  entry("delivery", amount, { noteId: id, rate: value ? rate(value) : null, ...over });

const owed = (entries: RatedEntry[], fallback: ExchangeRate | null = inForce) =>
  bolivianBalance(entries, fallback)?.balance.toDecimalString();

describe("bolivianBalance", () => {
  it("values each note at its own rate", () => {
    // 2.016 × 12,00 + 8.000 × 12,00 + 8.000 × 11,97 + 696 × 11,85
    const entries = [
      note("8421", "2016", "12"),
      note("12414", "8000", "12"),
      note("12416", "8000", "11.97"),
      note("12419", "696", "11.85"),
    ];
    expect(owed(entries)).toBe("224199.60");
    expect(bolivianBalance(entries, null)?.usesRateInForce).toBe(false);
  });

  it("owes nothing once paid in full in dollars, whatever the payment's rate", () => {
    expect(
      bolivianBalance([note("1", "100", "12"), entry("payment", "-100", { rate: rate("11.50") })], inForce),
    ).toBeNull();
  });

  it("lets a payment settle the oldest note first, and the chosen one before it", () => {
    const notes = [note("1", "100", "12"), note("2", "100", "11")];
    expect(owed([...notes, entry("payment", "-100")])).toBe("1100.00");
    expect(owed([...notes, entry("payment", "-100", { paidNoteId: "2" })])).toBe("1200.00");
  });

  it("lets a payment settle interest before capital, and a discount only what it discounts", () => {
    const debts = [note("1", "100", "12"), entry("charge", "30", { isInterest: true })];
    expect(owed([...debts, entry("payment", "-30")])).toBe("1200.00");
    expect(owed([...debts, entry("charge", "-30", { isInterest: true })])).toBe("1200.00");
    expect(owed([...debts, entry("charge", "-30")])).toBe("1202.10");
  });

  it("takes a return off the debt at its own rate", () => {
    expect(
      owed([
        note("1", "100", "12"),
        note("2", "100", "11"),
        entry("return", "-40", { noteId: "3", rate: rate("11") }),
      ]),
    ).toBe("1860.00");
  });

  it("uses the rate in force for debts without their own, and says so", () => {
    const opening = entry("opening_balance", "1000");
    expect(bolivianBalance([opening, note("1", "100", "12")], inForce)).toMatchObject({
      usesRateInForce: true,
    });
    expect(owed([opening, note("1", "100", "12")])).toBe("13270.00");
    expect(bolivianBalance([opening], null)).toBeNull();
  });

  it("lowers another campaign's debt with money in favor, as the balance in dollars does", () => {
    expect(
      owed([
        note("1", "100", "12"),
        entry("payment", "-150"),
        note("2", "100", "11", { campaignId: "summer" }),
      ]),
    ).toBe("550.00");
  });

  it("counts money paid before the debt it ends up covering", () => {
    expect(owed([entry("payment", "-50"), note("1", "100", "12")])).toBe("600.00");
  });
});
