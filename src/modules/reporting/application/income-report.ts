import type { Actor } from "@/shared/application/actor";
import { ExchangeRate } from "@/shared/domain/exchange-rate";
import { Money } from "@/shared/domain/money";
import { PAYMENT_METHODS, type PaymentMethod } from "@/modules/collections/domain/payment";
import { periodStart, type Period } from "../domain/period";
import { reportFilterFor } from "./report-filter";
import { ledgerPieces, type LedgerPiece } from "./report-ledger";
import type { ReportDeps } from "./report-ports";

export type IncomeFigures = {
  /** Payments received. */
  payments: number;
  /** US$ by how they were paid. */
  byMethod: Record<PaymentMethod, string>;
  total: string;
  /** Bolivianos received, or their equivalent for payments in dollars (D39). */
  bolivianos: string;
};

export type IncomeRow = IncomeFigures & { periodStart: string };

export type Income = { period: Period; rows: IncomeRow[]; totals: IncomeFigures };

/**
 * Report 4: payments received per day, week or month, by method, in dollars and in bolivianos.
 * Each payment counts on its date; a technician sees the part that settled their sales (D46).
 */
export async function income(deps: ReportDeps, actor: Actor, input: unknown): Promise<Income> {
  const filter = reportFilterFor(actor, input);
  const period = filter.period ?? "month";
  const { pieces } = await ledgerPieces(deps, filter);
  const received = pieces.filter(
    (piece) =>
      piece.kind === "payment" &&
      piece.source.type === "payment" &&
      (filter.from === undefined || piece.date >= filter.from) &&
      (filter.to === undefined || piece.date <= filter.to),
  );
  const payments = await deps.statements.payments([...new Set(received.map((piece) => piece.source.id))]);

  const figures = (some: readonly LedgerPiece[]): IncomeFigures => {
    const byMethod = perMethod(() => Money.zero());
    let bolivianos = Money.zero("BOB");
    for (const [paymentId, own] of Map.groupBy(some, (piece) => piece.source.id)) {
      const payment = payments.get(paymentId);
      if (!payment) continue;
      const usd = Money.sum(own.map((piece) => piece.amount.negate()));
      byMethod[payment.method] = byMethod[payment.method].add(usd);
      // The whole payment shows what was received; a part of it, its share at the payment's rate.
      const whole = usd.equals(Money.parse(payment.usdAmount));
      bolivianos = bolivianos.add(
        whole && payment.currency === "BOB"
          ? Money.parse(payment.amount, "BOB")
          : ExchangeRate.parse(payment.exchangeRate).toBob(usd),
      );
    }
    return {
      payments: new Set(some.map((piece) => piece.source.id)).size,
      byMethod: perMethod((method) => byMethod[method].toDecimalString()),
      total: Money.sum(Object.values(byMethod)).toDecimalString(),
      bolivianos: bolivianos.toDecimalString(),
    };
  };

  const rows = [...Map.groupBy(received, (piece) => periodStart(piece.date, period))]
    .map(([start, own]) => ({ periodStart: start, ...figures(own) }))
    .toSorted((a, b) => a.periodStart.localeCompare(b.periodStart));
  return { period, rows, totals: figures(received) };
}

function perMethod<T>(value: (method: PaymentMethod) => T): Record<PaymentMethod, T> {
  return Object.fromEntries(PAYMENT_METHODS.map((method) => [method, value(method)])) as Record<
    PaymentMethod,
    T
  >;
}
