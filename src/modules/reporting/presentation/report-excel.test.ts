import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { reportWorkbook } from "./report-excel";

describe("reportWorkbook", () => {
  it("writes the title, the scope and a table whose figures Excel can add up (D62)", async () => {
    const buffer = await reportWorkbook("1. Resumen del técnico", {
      scope: ["Campaña Verano 2026", "Montos en US$"],
      sections: [
        {
          columns: [
            { key: "name", label: "Técnico", kind: "text" },
            { key: "since", label: "Desde", kind: "date" },
            { key: "sales", label: "Ventas netas", kind: "money" },
            { key: "share", label: "% cobrado", kind: "perMille" },
          ],
          rows: [
            { name: "Favio", since: "2026-10-20", sales: "1900.00", share: 1000 },
            { name: "Saul", since: "2026-10-26", sales: "2200.00", share: null },
          ],
          totals: { name: "Total", since: null, sales: "4100.00", share: 463 },
        },
      ],
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0]!;
    const column = (row: number) => (sheet.getRow(row).values as ExcelJS.CellValue[]).slice(1);

    expect(sheet.name).toBe("1. Resumen del técnico");
    expect(column(1)).toEqual(["1. Resumen del técnico"]);
    expect(column(2)).toEqual(["Campaña Verano 2026"]);
    expect(column(3)).toEqual(["Montos en US$"]);
    expect(String(column(4)[0])).toMatch(/^Generado el /);
    expect(column(6)).toEqual(["Técnico", "Desde", "Ventas netas", "% cobrado"]);
    expect(column(7)).toEqual(["Favio", new Date(Date.UTC(2026, 9, 20)), 1900, 1]);
    expect(sheet.getRow(7).getCell(3).numFmt).toBe("#,##0.00");
    expect(sheet.getRow(7).getCell(4).numFmt).toBe("0.0%");
    expect(sheet.getRow(8).getCell(3).value).toBe(2200);
    expect(sheet.getRow(8).getCell(4).value).toBeNull();
    const totals = sheet.getRow(9);
    expect([1, 2, 3, 4].map((cell) => totals.getCell(cell).value)).toEqual(["Total", null, 4100, 0.463]);
    expect(totals.font?.bold).toBe(true);
  });
});
