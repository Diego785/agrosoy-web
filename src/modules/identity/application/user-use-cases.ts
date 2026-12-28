import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { newUserAccount, userProfile, type UserProfile } from "../domain/user-account";
import type { OwnCredentials, PasswordGenerator, UserDirectory, UserSummary, WorkZones } from "./ports";
import { changeOwnPasswordSchema, createUserSchema, updateUserSchema, userIdSchema } from "./user-schemas";

export type UserAdminDeps = {
  users: UserDirectory;
  passwords: PasswordGenerator;
  audit: AuditTrail;
  zones: WorkZones;
};

/** Administration creates every account; there is no self sign-up. */
export async function createUser(
  deps: UserAdminDeps,
  actor: Actor,
  input: unknown,
): Promise<{ id: string; temporaryPassword: string }> {
  assertCan(actor, "users.manage");
  const account = newUserAccount(validateInput(createUserSchema, input));
  await checkWorkZone(deps.zones, account);
  const temporaryPassword = deps.passwords.generate();

  const { id } = await deps.users.create(account, temporaryPassword);
  await deps.audit.record({
    actorId: actor.id,
    action: "identity.create_user",
    entityType: "user",
    entityId: id,
    payload: account,
  });
  // Shown once to the administrator, who hands it over; it is never stored in clear text.
  return { id, temporaryPassword };
}

export async function listUsers(deps: Pick<UserAdminDeps, "users">, actor: Actor): Promise<UserSummary[]> {
  assertCan(actor, "users.manage");
  return deps.users.list();
}

export async function getUser(
  deps: Pick<UserAdminDeps, "users">,
  actor: Actor,
  input: unknown,
): Promise<UserSummary> {
  assertCan(actor, "users.manage");
  const { userId } = validateInput(userIdSchema, input);
  return findExisting(deps.users, userId);
}

/** Name, position, CI, zone of work and whether they also sell; the username and role stay as created. */
export async function updateUser(
  deps: Pick<UserAdminDeps, "users" | "audit" | "zones">,
  actor: Actor,
  userId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "users.manage");
  const user = await findExisting(deps.users, validateInput(userIdSchema, { userId }).userId);
  const profile = userProfile(validateInput(updateUserSchema, input), user.role);
  await checkWorkZone(deps.zones, profile, user.workZoneId);

  await deps.users.updateProfile(user.id, profile);
  await deps.audit.record({
    actorId: actor.id,
    action: "identity.update_user",
    entityType: "user",
    entityId: user.id,
    payload: profile,
  });
}

export async function setUserActive(
  deps: Pick<UserAdminDeps, "users" | "audit">,
  actor: Actor,
  input: unknown,
  active: boolean,
): Promise<void> {
  assertCan(actor, "users.manage");
  const { userId } = validateInput(userIdSchema, input);
  if (!active && userId === actor.id) {
    // Prevents locking the last administrator out by accident.
    throw new DomainError("FORBIDDEN", { reason: "self_deactivation" });
  }
  await findExisting(deps.users, userId);

  await deps.users.setActive(userId, active);
  await deps.audit.record({
    actorId: actor.id,
    action: active ? "identity.reactivate_user" : "identity.deactivate_user",
    entityType: "user",
    entityId: userId,
    payload: {},
  });
}

export async function resetUserPassword(
  deps: UserAdminDeps,
  actor: Actor,
  input: unknown,
): Promise<{ temporaryPassword: string }> {
  assertCan(actor, "users.manage");
  const { userId } = validateInput(userIdSchema, input);
  await findExisting(deps.users, userId);
  const temporaryPassword = deps.passwords.generate();

  await deps.users.setTemporaryPassword(userId, temporaryPassword);
  await deps.audit.record({
    actorId: actor.id,
    action: "identity.reset_password",
    entityType: "user",
    entityId: userId,
    payload: {},
  });
  return { temporaryPassword };
}

/** Any signed-in user can change their own password; it also clears the temporary-password flag. */
export async function changeOwnPassword(
  deps: { users: UserDirectory; credentials: OwnCredentials; audit: AuditTrail },
  actor: Actor,
  input: unknown,
): Promise<void> {
  const { currentPassword, newPassword } = validateInput(changeOwnPasswordSchema, input);

  await deps.credentials.changePassword(currentPassword, newPassword);
  await deps.users.clearMustChangePassword(actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "identity.change_own_password",
    entityType: "user",
    entityId: actor.id,
    payload: {},
  });
}

/** The id comes from the browser; a zone deactivated after it was assigned may stay. */
async function checkWorkZone(zones: WorkZones, profile: UserProfile, currentZoneId: string | null = null) {
  const { workZoneId } = profile;
  if (workZoneId && workZoneId !== currentZoneId && !(await zones.exists(workZoneId))) {
    throw new DomainError("VALIDATION_FAILED", {
      fieldErrors: { workZoneId: ["La zona elegida ya no existe."] },
    });
  }
}

async function findExisting(users: UserDirectory, userId: string): Promise<UserSummary> {
  const user = await users.findById(userId);
  if (!user) throw new DomainError("NOT_FOUND", { entity: "user", userId });
  return user;
}
