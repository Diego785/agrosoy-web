"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/modules/identity/presentation/current-user";
import type { ActionResult } from "@/shared/presentation/action-result";
import { runAction } from "@/shared/presentation/run-action";
import { sendTestEmail } from "../application/email-use-cases";
import { notificationDeps } from "./notification-deps";
import { EMAIL_SETTINGS_PATH } from "./notification-routes";

export async function sendTestEmailAction(): Promise<
  ActionResult<{ to: string } & ({ sent: true } | { sent: false; error: string })>
> {
  return runAction(async () => {
    const actor = await requireActor();
    const result = await sendTestEmail(notificationDeps(), actor);
    revalidatePath(EMAIL_SETTINGS_PATH);
    return result;
  });
}
