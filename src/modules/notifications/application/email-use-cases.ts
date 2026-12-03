import type { Actor } from "@/shared/application/actor";
import { assertCan } from "@/shared/application/permissions";
import { DomainError } from "@/shared/domain/domain-error";
import { isDailyEmailDue, isEmptyDigest } from "../domain/daily-email";
import { digestFor, loadDigestSources } from "./daily-digest";
import type { EmailMessage, NotificationDeps, SentEmail } from "./notification-ports";

/** Sends one email and records how it went; a refusal is recorded, never thrown. */
async function deliver(
  deps: Pick<NotificationDeps, "log">,
  mailer: NonNullable<NotificationDeps["mailer"]>,
  id: string,
  message: EmailMessage,
): Promise<{ sent: true } | { sent: false; error: string }> {
  try {
    await mailer.send(message);
    await deps.log.finish(id, { status: "sent", subject: message.subject });
    return { sent: true };
  } catch (error) {
    const text = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    await deps.log.finish(id, { status: "failed", subject: message.subject, error: text });
    return { sent: false, error: text };
  }
}

export type DailyRun = { runDate: string; sent: number; failed: number };

/**
 * The day's emails (D66), from 7:00 Bolivia time: each person with a real address and something
 * waiting gets one. Each is written down before it goes, so a restart, an overlapping check or a
 * second server never sends it twice; one that fails is recorded and not tried again that day.
 * Without an SMTP account nothing happens.
 */
export async function sendDailyEmails(deps: NotificationDeps, now: Date): Promise<DailyRun | null> {
  const mailer = deps.mailer;
  if (!mailer || !isDailyEmailDue(now)) return null;
  const runDate = deps.today();
  if (await deps.log.runFinished(runDate)) return null;

  const [recipients, sources] = await Promise.all([deps.recipients.list(), loadDigestSources(deps)]);
  const run: DailyRun = { runDate, sent: 0, failed: 0 };
  for (const recipient of recipients) {
    const digest = await digestFor(sources, recipient.actor, runDate);
    if (isEmptyDigest(digest)) continue;
    const id = await deps.log.claimDaily(runDate, recipient.actor.id, recipient.email);
    if (id === null) continue;
    const result = await deliver(deps, mailer, id, {
      to: recipient.email,
      ...deps.render(digest, recipient, { test: false }),
    });
    if (result.sent) run.sent++;
    else run.failed++;
  }
  await deps.log.finishRun(runDate);
  return run;
}

const refuse = (message: string) =>
  new DomainError("VALIDATION_FAILED", { fieldErrors: { root: [message] } });

/**
 * Administration sends itself the email it would get today, to check the account works; with
 * nothing waiting it says so. It is recorded like the daily ones.
 */
export async function sendTestEmail(
  deps: NotificationDeps,
  actor: Actor,
): Promise<{ to: string } & ({ sent: true } | { sent: false; error: string })> {
  assertCan(actor, "company.manage");
  const mailer = deps.mailer;
  if (!mailer) throw refuse("El servidor no tiene una cuenta de correo configurada.");
  const recipient = (await deps.recipients.list()).find((candidate) => candidate.actor.id === actor.id);
  if (!recipient) throw refuse("Tu usuario no tiene un correo real. Agrégalo en Usuarios.");

  const digest = await digestFor(await loadDigestSources(deps), recipient.actor, deps.today());
  const id = await deps.log.recordTest(actor.id, recipient.email);
  const result = await deliver(deps, mailer, id, {
    to: recipient.email,
    ...deps.render(digest, recipient, { test: true }),
  });
  return { to: recipient.email, ...result };
}

export type EmailOverview = {
  /** Who the emails come from; null without an SMTP account. */
  from: string | null;
  emails: SentEmail[];
};

/** Whether email is set up, and the latest emails with how each went. */
export async function emailOverview(
  deps: Pick<NotificationDeps, "mailer" | "log">,
  actor: Actor,
): Promise<EmailOverview> {
  assertCan(actor, "company.manage");
  return { from: deps.mailer?.from ?? null, emails: await deps.log.recent(50) };
}
