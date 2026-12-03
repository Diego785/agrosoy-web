import { describe, expect, it } from "vitest";
import { vehicleCostsSection } from "./travel-report-tables";

describe("report 15's table (D68)", () => {
  it("shows each vehicle by name and its month as text, with only the amounts as figures", () => {
    const amounts = {
      repairs: "1200.00",
      accessories: "0.00",
      total: "1200.00",
      byTechnician: "0.00",
      byCompany: "1200.00",
    };
    const section = vehicleCostsSection({
      rows: [
        {
          vehicle: { id: "6f1c2b5e-0d3a-4a8e-9b7c-2e4f6a8b0c1d", name: "3456-QA" },
          personInCharge: "Técnico Prueba",
          month: "2026-12-01",
          ...amounts,
        },
      ],
      totals: amounts,
    });
    expect(section.rows).toEqual([
      { vehicle: "3456-QA", personInCharge: "Técnico Prueba", month: "Diciembre 2026", ...amounts },
    ]);
  });
});
