import { describe, expect, it } from "vitest";
import { actorWithRole } from "@test/actors";
import type { Digest } from "../domain/daily-email";
import { digestRenderer } from "./digest-email";

const fulvin = {
  code: "FUL-20L",
  productName: "Fulvin 40-22",
  content: "20.000",
  unit: "l",
  saleUnit: "measure",
} as const;
const empty: Digest = {
  expiringLots: [],
  belowMinimum: [],
  transfersToReceive: [],
  lateTransfers: [],
  overdueCustomers: [],
  legalInstallments: [],
};
const recipient = { actor: actorWithRole("admin", "u1", "Lucía Rojas"), email: "lucia@agrosoil.test" };
const render = digestRenderer("https://agrosoil.test/");

describe("digestRenderer", () => {
  it("lists the first ten of each kind and links to the rest", () => {
    const customers = Array.from({ length: 12 }, (_, index) => ({
      id: `c${index}`,
      name: `Cliente ${index + 1}`,
      overdue: "100.00",
    }));
    const email = render({ ...empty, overdueCustomers: customers }, recipient, { test: false });

    expect(email.subject).toBe("Agrosoil · 12 clientes con deuda vencida");
    expect(email.text).toContain("- Cliente 10: US$ 100,00");
    expect(email.text).not.toContain("Cliente 11");
    expect(email.text).toContain("… y 2 más.");
    expect(email.text).toContain(
      "Ver los estados de cuenta: https://agrosoil.test/statements?technician=all&status=overdue",
    );
  });

  it("says when a lot already expired, and escapes names in the HTML", () => {
    const email = render(
      {
        ...empty,
        expiringLots: [
          {
            warehouse: { id: "w", name: "Almacén <Norte>" },
            presentation: fulvin,
            lotCode: "F-1",
            expiresOn: "2026-11-30",
            days: -2,
            quantity: "40.000",
          },
        ],
      },
      recipient,
      { test: false },
    );

    expect(email.text).toContain(
      "lote F-1: venció el 30/11/2026 (hace 2 días) · 40 litros en Almacén <Norte>",
    );
    expect(email.html).toContain("Almacén &#60;Norte&#62;");
    expect(email.html).not.toContain("<Norte>");
  });
});
