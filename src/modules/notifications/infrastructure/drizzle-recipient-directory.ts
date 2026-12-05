import { effectivePermissions } from "@/shared/application/permissions";
import type { DbExecutor } from "@/shared/infrastructure/db/client";
import { drizzlePermissionSettings } from "@/modules/identity/infrastructure/drizzle-permission-settings";
import { drizzleUserDirectory } from "@/modules/identity/infrastructure/drizzle-user-directory";
import type { RecipientDirectory } from "../application/notification-ports";

/** Active users with a real address; placeholder addresses (D8) never get email. */
export function drizzleRecipientDirectory(executor: DbExecutor): RecipientDirectory {
  return {
    async list() {
      const [users, overrides] = await Promise.all([
        drizzleUserDirectory(executor).list(),
        drizzlePermissionSettings(executor).overrides(),
      ]);
      return users.flatMap((user) =>
        user.active && user.email
          ? [
              {
                actor: {
                  id: user.id,
                  name: user.name,
                  role: user.role,
                  permissions: effectivePermissions(user.role, overrides),
                },
                email: user.email,
              },
            ]
          : [],
      );
    },
  };
}
