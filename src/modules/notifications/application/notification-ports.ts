import type { Actor } from "@/shared/application/actor";
import type {
  StockMinimumRepository,
  StockReader,
  TransferRepository,
  WarehouseRepository,
} from "@/modules/inventory/application/inventory-ports";
import type { LegalDeps } from "@/modules/legal-collection/application/legal-use-cases";
import type { StatementDeps } from "@/modules/receivables/application/statement-use-cases";
import type { Digest, EmailKind, EmailStatus } from "../domain/daily-email";

/** Someone the app may write to: an active user with a real address, as they are allowed today. */
export type Recipient = { actor: Actor; email: string };

export interface RecipientDirectory {
  /** Active users with a real email address, each with the permissions their role has now. */
  list(): Promise<Recipient[]>;
}

export type EmailMessage = { to: string; subject: string; text: string; html: string };

/** The SMTP account in the server's settings (D66). */
export interface Mailer {
  /** Who the emails come from, as the account is set up. */
  readonly from: string;
  /** Throws when the server refuses it. */
  send(message: EmailMessage): Promise<void>;
}

export type SentEmail = {
  id: string;
  kind: EmailKind;
  runDate: string | null;
  toAddress: string;
  userName: string | null;
  subject: string | null;
  status: EmailStatus;
  error: string | null;
  createdAt: Date;
};

/** The record of what was sent, which also keeps a day's email from going twice. */
export interface EmailLog {
  runFinished(runDate: string): Promise<boolean>;
  finishRun(runDate: string): Promise<void>;
  /** Writes the day's email for a user as being sent; null when another run already did. */
  claimDaily(runDate: string, userId: string, to: string): Promise<string | null>;
  recordTest(userId: string, to: string): Promise<string>;
  finish(
    id: string,
    result: { status: "sent"; subject: string } | { status: "failed"; subject: string; error: string },
  ): Promise<void>;
  /** Newest first. */
  recent(limit: number): Promise<SentEmail[]>;
}

/** Writes a person's email in Spanish; the presentation layer owns the wording (D11). */
export type DigestRenderer = (
  digest: Digest,
  recipient: Recipient,
  options: { test: boolean },
) => Omit<EmailMessage, "to">;

export type NotificationDeps = {
  recipients: RecipientDirectory;
  /** Null without an SMTP account: nothing is sent, and nothing fails. */
  mailer: Mailer | null;
  log: EmailLog;
  render: DigestRenderer;
  inventory: {
    warehouses: WarehouseRepository;
    reader: StockReader;
    minimums: StockMinimumRepository;
    transfers: TransferRepository;
  };
  statements: StatementDeps;
  /** The legal department's cases, for the installments of their agreements (D69). */
  legal: Pick<LegalDeps, "cases" | "lookups" | "settings" | "today">;
  /** Today's business date in Bolivia. */
  today: () => string;
};
