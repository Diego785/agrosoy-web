import { describe, expect, it } from "vitest";
import { totalsRow, withoutChosen } from "./report-columns";
import type { ReportColumn } from "./report-table";

const columns: ReportColumn[] = [
  { key: "date", label: "Fecha", kind: "date" },
  { key: "number", label: "Boleta", kind: "text" },
  { key: "warehouse", label: "Almacén", kind: "text" },
  { key: "amount", label: "US$", kind: "money" },
];

describe("report columns (D62)", () => {
  it("writes Total under the first text column, never under a date", () => {
    expect(totalsRow(columns, { amount: "10.00" })).toEqual({ number: "Total", amount: "10.00" });
    expect(totalsRow(columns.slice(2), { amount: "10.00" })).toEqual({ warehouse: "Total", amount: "10.00" });
  });

  it("drops the columns a filter already fixed", () => {
    const warehouse = "7c5f5d1e-5a3b-4f43-9a52-0d1f7c2b9e10";
    expect(withoutChosen(columns, { warehouse }).map((column) => column.key)).toEqual([
      "date",
      "number",
      "amount",
    ]);
  });
});
