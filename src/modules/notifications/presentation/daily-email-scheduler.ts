import { sendDailyEmails } from "../application/email-use-cases";
import { smtpMailerFromEnv } from "../infrastructure/smtp-mailer";
import { notificationDeps } from "./notification-deps";

/** How often the server looks whether the day's emails are due (D66). */
const CHECK_EVERY_MS = 5 * 60_000;

let started = false;

/**
 * Started once when the production server boots (instrumentation.ts). Every five minutes it sends
 * the day's emails if it is past 7:00 in Bolivia and they haven't gone; the record in the database
 * keeps a restart from sending them twice. Without an SMTP account it never starts.
 */
export function startDailyEmailScheduler(): void {
  if (started || smtpMailerFromEnv() === null) return;
  started = true;
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      const run = await sendDailyEmails(notificationDeps(), new Date());
      if (run) console.info(`Correos del ${run.runDate}: ${run.sent} enviados, ${run.failed} con error.`);
    } catch (error) {
      console.error("No se pudieron enviar los correos del día.", error);
    } finally {
      running = false;
    }
  };
  // Not at once: the server is still starting and migrations may have just run.
  setTimeout(() => void check(), 60_000).unref();
  setInterval(() => void check(), CHECK_EVERY_MS).unref();
  console.info("Correos diarios activos: se envían desde las 7:00.");
}
