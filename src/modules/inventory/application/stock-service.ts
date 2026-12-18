import { stockReversalsOf, type StockPosting, type StockSource } from "../domain/stock";
import type { StockLedger } from "./inventory-ports";

// How documents move stock. Their use cases check the actor's permissions and run in the same
// transaction, so a document and its movements are saved together or not at all (D3, D6).

export async function postStock(
  ledger: StockLedger,
  postings: readonly StockPosting[],
  actorId: string,
): Promise<void> {
  if (postings.length > 0) await ledger.append(postings, actorId);
}

/**
 * Cancels every movement a document wrote, dated the day of the void (D6); only those of some lots
 * when a correction names them (D69).
 */
export async function reverseStock(
  ledger: StockLedger,
  source: StockSource,
  date: string,
  actorId: string,
  lotIds?: readonly string[],
): Promise<void> {
  const movements = await ledger.movementsOf(source);
  const only = lotIds && new Set(lotIds);
  const reversed = only ? movements.filter((movement) => only.has(movement.lotId)) : movements;
  await postStock(ledger, stockReversalsOf(reversed, date), actorId);
}
