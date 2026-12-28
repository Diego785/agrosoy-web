import { Money } from "@/shared/domain/money";

/** A typed amount as Money, or null while it isn't one yet. */
export function typedMoney(value: string | undefined): Money | null {
  try {
    return Money.parse((value ?? "").trim().replace(",", "."));
  } catch {
    return null;
  }
}
