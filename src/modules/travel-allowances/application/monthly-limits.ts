import { z } from "zod";
import type { Actor } from "@/shared/application/actor";
import type { AuditTrail } from "@/shared/application/audit-trail";
import { assertCan } from "@/shared/application/permissions";
import { validateInput } from "@/shared/application/validate-input";
import { DomainError } from "@/shared/domain/domain-error";
import { Money } from "@/shared/domain/money";
import { DEFAULT_MONTHLY_LIMIT, limitUse, monthOf } from "../domain/expense-report";
import { monthlyLimitSchema } from "./travel-schemas";
import type { ExpenseReportRepository, MonthlyLimitStore, TravelLookups } from "./travel-ports";

export type MonthlyLimitDeps = {
  limits: MonthlyLimitStore;
  reports: Pick<ExpenseReportRepository, "spentInMonth">;
  lookups: Pick<TravelLookups, "technicians">;
  audit: AuditTrail;
  today: () => string;
};

export type TechnicianLimit = {
  technician: { id: string; name: string };
  /** True while it is the default Bs 4,800. */
  isDefault: boolean;
  limit: string;
  spent: string;
  remaining: string;
};

/** Each technician's limit, with what their sent reports add up to this month (D30). */
export async function listMonthlyLimits(
  deps: Pick<MonthlyLimitDeps, "limits" | "reports" | "lookups" | "today">,
  actor: Actor,
): Promise<{ month: string; technicians: TechnicianLimit[] }> {
  assertCan(actor, "travel.manage");
  const month = monthOf(deps.today());
  const [technicians, limits] = await Promise.all([deps.lookups.technicians(), deps.limits.list()]);
  const set = new Map(limits.map((limit) => [limit.technicianId, limit.amount]));
  return {
    month,
    technicians: await Promise.all(
      technicians.map(async (technician): Promise<TechnicianLimit> => {
        const limit = set.get(technician.id) ?? DEFAULT_MONTHLY_LIMIT;
        const spent = await deps.reports.spentInMonth(technician.id, month);
        return { technician, isDefault: !set.has(technician.id), ...limitUse(spent, limit) };
      }),
    ),
  };
}

export async function setMonthlyLimit(
  deps: Pick<MonthlyLimitDeps, "limits" | "lookups" | "audit">,
  actor: Actor,
  technicianId: unknown,
  input: unknown,
): Promise<void> {
  assertCan(actor, "travel.manage");
  const id = validateInput(z.uuid(), technicianId);
  const technician = (await deps.lookups.technicians()).find((candidate) => candidate.id === id);
  if (!technician) throw new DomainError("NOT_FOUND", { entity: "technician", id });
  const amount = Money.parse(validateInput(monthlyLimitSchema, input).amount, "BOB").toDecimalString();
  await deps.limits.set(id, amount, actor.id);
  await deps.audit.record({
    actorId: actor.id,
    action: "travel.set_monthly_limit",
    entityType: "user",
    entityId: id,
    payload: { amount },
  });
}
