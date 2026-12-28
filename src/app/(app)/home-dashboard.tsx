import {
  ArrowLeftRightIcon,
  ArrowRightIcon,
  BanknoteIcon,
  CalendarClockIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  GavelIcon,
  HourglassIcon,
  PackageIcon,
  PackageMinusIcon,
  PercentIcon,
  PlusIcon,
  SproutIcon,
  TriangleAlertIcon,
  UsersRoundIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { listCampaigns } from "@/modules/campaigns/application/campaign-use-cases";
import { campaignOn } from "@/modules/campaigns/domain/campaign";
import { drizzleCampaignRepository } from "@/modules/campaigns/infrastructure/drizzle-campaign-repository";
import { campaignLabel } from "@/modules/campaigns/presentation/campaign-labels";
import { CAMPAIGNS_PATH } from "@/modules/campaigns/presentation/campaign-routes";
import { pendingInterest } from "@/modules/collections/application/late-interest";
import { lateInterestDeps } from "@/modules/collections/presentation/collection-deps";
import { INTEREST_PATH, NEW_PAYMENT_PATH } from "@/modules/collections/presentation/collection-routes";
import { productsPage } from "@/modules/catalog/application/catalog-use-cases";
import { catalogDeps } from "@/modules/catalog/presentation/catalog-deps";
import { PRODUCTS_PATH } from "@/modules/catalog/presentation/catalog-routes";
import { searchCustomers } from "@/modules/customers/application/customer-use-cases";
import { customerDeps } from "@/modules/customers/presentation/customer-deps";
import { CUSTOMERS_PATH } from "@/modules/customers/presentation/customer-routes";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { inventoryTasks, type InventoryTasks } from "@/modules/inventory/application/inventory-tasks";
import { inventoryTaskDeps } from "@/modules/inventory/presentation/inventory-deps";
import {
  BELOW_MINIMUM_PATH,
  COUNTS_PATH,
  STOCK_PATH,
  TRANSFERS_PATH,
  WITHDRAWALS_PATH,
  countPath,
  transferPath,
  withdrawalPath,
} from "@/modules/inventory/presentation/inventory-routes";
import { TRANSFER_ALERT_DAYS } from "@/modules/inventory/domain/transfer";
import {
  dueInstallments,
  listLegalCases,
  type InstallmentAlert,
} from "@/modules/legal-collection/application/legal-use-cases";
import { legalDeps } from "@/modules/legal-collection/presentation/legal-deps";
import { LEGAL_CASES_PATH, NEW_LEGAL_CASE_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { portfolioStatement } from "@/modules/receivables/application/statement-use-cases";
import { statementDeps } from "@/modules/receivables/presentation/statement-deps";
import { STATEMENTS_PATH } from "@/modules/receivables/presentation/statement-routes";
import { listNotes } from "@/modules/sales/application/note-use-cases";
import { drizzleNoteRepository } from "@/modules/sales/infrastructure/drizzle-note-repository";
import { NEW_NOTE_PATH, NOTES_PATH } from "@/modules/sales/presentation/note-routes";
import { can, type Permission } from "@/shared/application/permissions";
import type { Actor } from "@/shared/application/actor";
import { Money } from "@/shared/domain/money";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { formatCount, formatUsd } from "@/shared/presentation/format";
import { ROLE_LABELS } from "@/shared/presentation/role-labels";
import { FiguresSkeleton, Loading, Skeleton } from "@/shared/presentation/skeletons";

const SHORTCUTS: readonly {
  title: string;
  text: string;
  href: string;
  icon: LucideIcon;
  permission: Permission;
  /** Left out for whoever has this one, who already has enough shortcuts. */
  unless?: Permission;
}[] = [
  {
    title: "Nueva boleta",
    text: "Registrar una entrega",
    href: NEW_NOTE_PATH,
    icon: PlusIcon,
    permission: "notes.manage",
  },
  {
    title: "Clientes",
    text: "Buscar o registrar",
    href: CUSTOMERS_PATH,
    icon: UsersRoundIcon,
    permission: "customers.view",
  },
  {
    title: "Registrar cobro",
    text: "Baja la deuda y da su recibo",
    href: NEW_PAYMENT_PATH,
    icon: BanknoteIcon,
    permission: "payments.manage",
  },
  {
    title: "Estados de cuenta",
    text: "Lo que debe cada cliente",
    href: STATEMENTS_PATH,
    icon: WalletIcon,
    permission: "statements.view",
  },
  {
    title: "Cobranza legal",
    text: "Los casos y lo que deben",
    href: LEGAL_CASES_PATH,
    icon: GavelIcon,
    permission: "legal.view",
    unless: "payments.manage",
  },
  {
    title: "Registrar cliente en legal",
    text: "Con el capital que debe",
    href: NEW_LEGAL_CASE_PATH,
    icon: PlusIcon,
    permission: "legal.register",
    unless: "payments.manage",
  },
];

/** "Buenos días" until noon in Bolivia, "Buenas tardes" until 7 p.m., then "Buenas noches". */
function greeting(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/La_Paz", hour: "numeric", hour12: false }).format(
      now,
    ),
  );
  return hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
}

/** "lunes, 2 de noviembre de 2026" */
function longToday() {
  return new Intl.DateTimeFormat("es-BO", { dateStyle: "full", timeZone: "America/La_Paz" }).format(
    new Date(),
  );
}

export async function HomeDashboard() {
  const actor = await requireActor();
  const shortcuts = SHORTCUTS.filter(
    (shortcut) => can(actor, shortcut.permission) && !(shortcut.unless && can(actor, shortcut.unless)),
  );
  const figures = await homeFigures(actor);

  return (
    <div className="flex flex-col gap-8">
      <header className="relative overflow-hidden rounded-2xl bg-sidebar px-6 py-7 text-sidebar-foreground shadow-sm md:px-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_16rem_at_100%_0%,color-mix(in_oklch,var(--brand-orange)_28%,transparent),transparent_65%),radial-gradient(30rem_18rem_at_0%_120%,color-mix(in_oklch,var(--brand-green-light)_40%,transparent),transparent_65%)]"
        />
        <p className="relative text-sm text-sidebar-foreground/70 first-letter:uppercase">{longToday()}</p>
        <h1 className="relative mt-1 text-2xl font-semibold tracking-tight text-white md:text-3xl">
          {greeting()}, {actor.name.split(" ")[0]}
        </h1>
        <p className="relative mt-1 text-sm text-sidebar-foreground/80">
          {ROLE_LABELS[actor.role]}
          {figures.campaign && (
            <>
              {" · Campaña "}
              <span className="font-medium text-white">{figures.campaign}</span>
            </>
          )}
        </p>
      </header>

      {shortcuts.length > 0 && (
        <section aria-label="Accesos directos" className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {shortcuts.map(({ title, text, href, icon: Icon }, index) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-4 rounded-xl border bg-card p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <span
                className={
                  index === 0
                    ? "flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground"
                    : "flex size-11 items-center justify-center rounded-xl bg-secondary text-secondary-foreground"
                }
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{title}</span>
                <span className="block truncate text-sm text-muted-foreground">{text}</span>
              </span>
              <ArrowRightIcon
                className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden
              />
            </Link>
          ))}
        </section>
      )}

      {figures.pending.length > 0 && (
        <section aria-labelledby="pending-title" className="flex flex-col gap-3">
          <h2 id="pending-title" className="text-sm font-semibold text-muted-foreground">
            Pendientes
          </h2>
          <div className="grid gap-2 lg:grid-cols-2">
            {figures.pending.map(({ text, note, href, icon: Icon, urgent }) => (
              <Link
                key={text}
                href={href}
                className={
                  urgent
                    ? "group flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/8 px-4 py-3 text-sm transition-colors hover:border-warning/60"
                    : "group flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-xs transition-colors hover:border-primary/40"
                }
              >
                <span
                  className={
                    urgent
                      ? "flex size-8 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning"
                      : "flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
                  }
                >
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{text}</span>
                  {note && <span className="text-muted-foreground"> · {note}</span>}
                </span>
                <ArrowRightIcon
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {figures.items.length > 0 && (
        <section aria-label="Resumen" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {figures.items.map(({ label, value, note, href, icon: Icon }) => (
            <Link
              key={label}
              href={href}
              className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs transition-colors hover:border-primary/40"
            >
              <span className="flex items-center justify-between text-sm text-muted-foreground">
                {label}
                <Icon className="size-4 text-highlight" aria-hidden />
              </span>
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{value}</span>
              {note && <span className="text-xs text-muted-foreground">{note}</span>}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

/** The home page while it loads: the green greeting, the shortcuts and the figures. */
export function HomeDashboardSkeleton() {
  return (
    <Loading label="Cargando inicio" className="gap-8">
      <div aria-hidden className="flex flex-col gap-2.5 rounded-2xl bg-sidebar px-6 py-7 md:px-8">
        <Skeleton className="h-3.5 w-48 bg-white/15" />
        <Skeleton className="h-8 w-64 bg-white/20" />
        <Skeleton className="h-3.5 w-56 bg-white/15" />
      </div>
      <div aria-hidden className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex items-center gap-4 rounded-xl border bg-card p-4 shadow-xs">
            <Skeleton className="size-11 shrink-0 rounded-xl" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </div>
      <FiguresSkeleton count={6} className="xl:grid-cols-3" />
    </Loading>
  );
}

const OVERDUE_STATEMENTS_PATH = `${STATEMENTS_PATH}?technician=all&status=overdue`;

type Figure = { label: string; value: string; note?: string; href: string; icon: LucideIcon };

/** Something waiting for this person; urgent when it is already late or short. */
type Pending = { text: string; note?: string; href: string; icon: LucideIcon; urgent?: boolean };

/** "1 traspaso por recibir", "3 traspasos por recibir". */
const counted = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${formatCount(count)} ${many}`;

/** What waits in inventory, each linked to the one to open when it is a single one (roadmap, week 4). */
function inventoryPending(tasks: InventoryTasks): Pending[] {
  const pending: Pending[] = [];
  const { transfersToReceive, withdrawalsToConfirm, countsToEnter, countsToApprove, lots } = tasks;
  if (transfersToReceive.count > 0)
    pending.push({
      text: counted(transfersToReceive.count, "traspaso por recibir", "traspasos por recibir"),
      note:
        transfersToReceive.overdue === 0
          ? undefined
          : transfersToReceive.overdue === 1
            ? `1 lleva más de ${TRANSFER_ALERT_DAYS} días`
            : `${formatCount(transfersToReceive.overdue)} llevan más de ${TRANSFER_ALERT_DAYS} días`,
      href: transfersToReceive.onlyId
        ? transferPath(transfersToReceive.onlyId)
        : `${TRANSFERS_PATH}?status=in_transit`,
      icon: ArrowLeftRightIcon,
      urgent: transfersToReceive.overdue > 0,
    });
  if (withdrawalsToConfirm.count > 0)
    pending.push({
      text: counted(withdrawalsToConfirm.count, "retiro por confirmar", "retiros por confirmar"),
      href: withdrawalsToConfirm.onlyId
        ? withdrawalPath(withdrawalsToConfirm.onlyId)
        : `${WITHDRAWALS_PATH}?status=recorded`,
      icon: PackageMinusIcon,
    });
  if (countsToEnter.count > 0)
    pending.push({
      text: counted(countsToEnter.count, "conteo por llenar", "conteos por llenar"),
      href: countsToEnter.onlyId ? countPath(countsToEnter.onlyId) : COUNTS_PATH,
      icon: ClipboardCheckIcon,
    });
  if (countsToApprove.count > 0)
    pending.push({
      text: counted(countsToApprove.count, "conteo por aprobar", "conteos por aprobar"),
      href: countsToApprove.onlyId ? countPath(countsToApprove.onlyId) : COUNTS_PATH,
      icon: ClipboardCheckIcon,
    });
  if (lots.expired + lots.expiring > 0)
    pending.push({
      text:
        lots.expired === 0
          ? counted(lots.expiring, "lote vence en 30 días o menos", "lotes vencen en 30 días o menos")
          : lots.expiring === 0
            ? counted(lots.expired, "lote vencido con stock", "lotes vencidos con stock")
            : `${formatCount(lots.expired + lots.expiring)} lotes vencidos o por vencer`,
      note:
        lots.expired > 0 && lots.expiring > 0
          ? `${counted(lots.expired, "ya vencido", "ya vencidos")} · ${formatCount(lots.expiring)} en 30 días o menos`
          : undefined,
      href: `${STOCK_PATH}?lots=expiring`,
      icon: CalendarClockIcon,
      urgent: lots.expired > 0,
    });
  if (tasks.belowMinimum > 0)
    pending.push({
      text: counted(tasks.belowMinimum, "producto bajo el mínimo", "productos bajo el mínimo"),
      href: BELOW_MINIMUM_PATH,
      icon: TriangleAlertIcon,
      urgent: true,
    });
  return pending;
}

/** The legal department's installments: those overdue first, then those due within 7 days (D74). */
function installmentPending(alerts: InstallmentAlert[]): Pending[] {
  const overdue = alerts.filter((alert) => alert.overdue);
  const soon = alerts.filter((alert) => !alert.overdue);
  const total = (list: InstallmentAlert[]) =>
    formatUsd(Money.sum(list.map((alert) => Money.parse(alert.pendingUsd))).toDecimalString());
  const href = `${LEGAL_CASES_PATH}?status=agreement`;
  return [
    ...(overdue.length > 0
      ? [
          {
            text: counted(
              overdue.length,
              "cuota de acuerdo legal vencida",
              "cuotas de acuerdos legales vencidas",
            ),
            note: total(overdue),
            href,
            icon: GavelIcon,
            urgent: true,
          },
        ]
      : []),
    ...(soon.length > 0
      ? [
          {
            text: counted(
              soon.length,
              "cuota de acuerdo legal vence esta semana",
              "cuotas de acuerdos legales vencen esta semana",
            ),
            note: total(soon),
            href,
            icon: GavelIcon,
          },
        ]
      : []),
  ];
}

/** The counts the home page shows, each only to who may see that list. */
async function homeFigures(
  actor: Actor,
): Promise<{ campaign?: string; items: Figure[]; pending: Pending[] }> {
  const db = getDb();
  const [portfolio, drafts, customers, products, campaigns, interest, inventory, legal] = await Promise.all([
    // A technician sees their own portfolio; everyone else, the whole company's.
    can(actor, "statements.view") ? portfolioStatement(statementDeps(), actor, {}) : undefined,
    can(actor, "notes.view")
      ? listNotes({ notes: drizzleNoteRepository(db) }, actor, { status: "draft" })
      : undefined,
    can(actor, "customers.view") ? searchCustomers(customerDeps(db), actor, {}) : undefined,
    can(actor, "catalog.view") ? productsPage(catalogDeps(db), actor, {}) : undefined,
    can(actor, "catalog.view")
      ? listCampaigns({ campaigns: drizzleCampaignRepository(db) }, actor)
      : undefined,
    // Interest waiting for administration once a due date passes (D38).
    can(actor, "payments.manage") ? pendingInterest(lateInterestDeps(db), actor) : undefined,
    // Transfers, withdrawals and counts waiting for this keeper or administration; lots and minimums.
    inventoryTasks(inventoryTaskDeps(db), actor),
    // The legal department's cases and the installments of their agreements (D74).
    can(actor, "legal.view") ? listLegalCases(legalDeps(db), actor, { status: "open" }) : undefined,
  ]);
  const current = campaigns && (campaignOn(campaigns, todayInBolivia()) ?? campaigns[0]);
  const items: Figure[] = [];
  const pending: Pending[] = [];
  if (portfolio) {
    const debtors = portfolio.customers.filter((customer) => customer.totals.status === "owing");
    // What those customers owe: a balance in another customer's favor doesn't lower it, as it doesn't
    // lower what is overdue (D64).
    const debt = Money.sum(debtors.map((customer) => Money.parse(customer.totals.balance)));
    const owing = debtors.length;
    // Overdue is what passed its campaign's due date (D37); age alone would count winter debt as
    // late months before it is due.
    const overdue = Money.sum(portfolio.customers.map((customer) => Money.parse(customer.overdue ?? "0")));
    const overdueCustomers = portfolio.customers.filter((customer) => customer.overdue !== null).length;
    // Whoever collects also finds them among what waits (D66), not only as a figure.
    if (overdueCustomers > 0 && can(actor, "payments.manage"))
      pending.push({
        text: counted(overdueCustomers, "cliente con deuda vencida", "clientes con deuda vencida"),
        note: formatUsd(overdue.toDecimalString()),
        href: OVERDUE_STATEMENTS_PATH,
        icon: HourglassIcon,
        urgent: true,
      });
    items.push(
      {
        label: "Deuda total",
        value: formatUsd(debt.toDecimalString()),
        note: owing === 1 ? "1 cliente con deuda" : `${formatCount(owing)} clientes con deuda`,
        href: `${STATEMENTS_PATH}?status=owing`,
        icon: WalletIcon,
      },
      {
        label: "Deuda vencida",
        value: formatUsd(overdue.toDecimalString()),
        note:
          overdueCustomers === 0
            ? "Ninguna campaña vencida por cobrar"
            : overdueCustomers === 1
              ? "1 cliente pasó el vencimiento"
              : `${formatCount(overdueCustomers)} clientes pasaron el vencimiento`,
        href: OVERDUE_STATEMENTS_PATH,
        icon: HourglassIcon,
      },
    );
  }
  if (legal && legal.cases.length > 0)
    items.push({
      label: "En cobranza legal",
      value: formatUsd(
        Money.sum(legal.cases.map((summary) => Money.parse(summary.totalUsd))).toDecimalString(),
      ),
      note: counted(legal.cases.length, "cliente, con su interés a hoy", "clientes, con su interés a hoy"),
      href: LEGAL_CASES_PATH,
      icon: GavelIcon,
    });
  if (drafts)
    items.push({
      label: "Boletas en borrador",
      value: formatCount(drafts.total),
      note: drafts.total > 0 ? "Pendientes de confirmar" : "Ninguna pendiente",
      href: `${NOTES_PATH}?status=draft`,
      icon: ClipboardListIcon,
    });
  if (customers)
    items.push({
      label: "Clientes activos",
      value: formatCount(customers.total),
      href: CUSTOMERS_PATH,
      icon: UsersRoundIcon,
    });
  if (products)
    items.push({
      label: "Productos activos",
      value: formatCount(products.total),
      href: PRODUCTS_PATH,
      icon: PackageIcon,
    });
  if (campaigns)
    items.push({
      label: "Campaña",
      value: current ? campaignLabel(current) : "Sin campaña",
      note: current ? undefined : "Crea la campaña para cargar precios",
      href: CAMPAIGNS_PATH,
      icon: SproutIcon,
    });
  return {
    campaign: current ? campaignLabel(current) : undefined,
    items,
    pending: [
      ...(interest && interest.proposals.length > 0
        ? [
            {
              text: counted(
                interest.proposals.length,
                "interés por mora por confirmar",
                "intereses por mora por confirmar",
              ),
              note: formatUsd(interest.totalUsd),
              href: INTEREST_PATH,
              icon: PercentIcon,
              urgent: true,
            },
          ]
        : []),
      ...pending,
      ...(legal ? installmentPending(dueInstallments(legal.cases, todayInBolivia())) : []),
      ...(inventory ? inventoryPending(inventory) : []),
    ],
  };
}
