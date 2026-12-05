import "server-only";
import nodemailer from "nodemailer";
import type { Mailer } from "../application/notification-ports";

/**
 * The SMTP account set in the server's `.env` (D66): SMTP_HOST, SMTP_PORT (587 by default; 465 uses
 * TLS from the start), SMTP_USER, SMTP_PASSWORD and SMTP_FROM. Without a host or a sender there is
 * no mailer, and the app only shows what waits on Inicio.
 */
export function smtpMailerFromEnv(env: Record<string, string | undefined> = process.env): Mailer | null {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim();
  if (!host || !from) return null;
  // A missing or mistyped port falls back to 587 rather than stopping the app.
  const port = Number.parseInt(env.SMTP_PORT ?? "", 10) || 587;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER.trim(), pass: env.SMTP_PASSWORD ?? "" } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return {
    from,
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}
