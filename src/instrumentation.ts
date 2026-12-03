/**
 * Runs once when a Next.js server starts. The production server starts the daily emails (D66); a
 * build, the dev server and a developer's copy of the data never send any.
 */
export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startDailyEmailScheduler } =
      await import("@/modules/notifications/presentation/daily-email-scheduler");
    startDailyEmailScheduler();
  }
}
