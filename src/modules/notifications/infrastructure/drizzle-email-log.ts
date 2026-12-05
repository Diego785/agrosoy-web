import { desc, eq, sql } from "drizzle-orm";
import { users } from "@/modules/identity/infrastructure/auth.tables";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import type { EmailLog } from "../application/notification-ports";
import { dailyEmailRuns, sentEmails } from "./notifications.tables";

export function drizzleEmailLog(executor: DbExecutor): EmailLog {
  return {
    async runFinished(runDate) {
      return (await executor.$count(dailyEmailRuns, eq(dailyEmailRuns.runDate, runDate))) > 0;
    },

    async finishRun(runDate) {
      await executor.insert(dailyEmailRuns).values({ runDate }).onConflictDoNothing();
    },

    async claimDaily(runDate, userId, to) {
      // The partial unique index makes this the lock: only one run writes a person's email of the day.
      const [row] = await executor
        .insert(sentEmails)
        .values({ kind: "daily", runDate, userId, toAddress: to })
        .onConflictDoNothing({
          target: [sentEmails.runDate, sentEmails.userId],
          where: sql`${sentEmails.kind} = 'daily'`,
        })
        .returning({ id: sentEmails.id });
      return row?.id ?? null;
    },

    async recordTest(userId, to) {
      const [row] = await executor
        .insert(sentEmails)
        .values({ kind: "test", userId, toAddress: to })
        .returning({ id: sentEmails.id });
      if (!row) throw new Error("Insert returned no email");
      return row.id;
    },

    async finish(id, result) {
      await executor
        .update(sentEmails)
        .set({
          status: result.status,
          subject: result.subject,
          error: result.status === "failed" ? result.error : null,
        })
        .where(eq(sentEmails.id, id));
    },

    async recent(limit) {
      return executor
        .select({
          id: sentEmails.id,
          kind: sentEmails.kind,
          runDate: sentEmails.runDate,
          toAddress: sentEmails.toAddress,
          userName: users.name,
          subject: sentEmails.subject,
          status: sentEmails.status,
          error: sentEmails.error,
          createdAt: sentEmails.createdAt,
        })
        .from(sentEmails)
        .leftJoin(users, eq(users.id, sentEmails.userId))
        .orderBy(desc(sentEmails.createdAt))
        .limit(limit);
    },
  };
}
