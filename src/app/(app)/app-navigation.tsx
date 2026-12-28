import {
  ArrowLeftRightIcon,
  BoxesIcon,
  Building2Icon,
  CarIcon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileSpreadsheetIcon,
  GaugeIcon,
  GavelIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  MailIcon,
  PackageIcon,
  PackageMinusIcon,
  ReceiptIcon,
  ReceiptTextIcon,
  ShoppingCartIcon,
  SproutIcon,
  TagsIcon,
  TruckIcon,
  UserCogIcon,
  UsersRoundIcon,
  WalletIcon,
  WarehouseIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import { getCurrentUser, requireActor } from "@/modules/identity/presentation/current-user";
import { UserMenu } from "@/modules/identity/presentation/user-menu";
import type { Actor } from "@/shared/application/actor";
import { can, type Permission } from "@/shared/application/permissions";
import type { UserMenuPlacement } from "@/shared/presentation/app-shell";
import { NavigationLinks, type NavigationSection } from "@/shared/presentation/navigation-links";
import { ROLE_LABELS } from "@/shared/presentation/role-labels";
import { Skeleton } from "@/shared/presentation/skeletons";

/** Shown to whoever has the permission, or any of several. */
type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  permission?: Permission | readonly Permission[];
};

const allowed = (actor: Actor, item: NavigationItem) =>
  item.permission === undefined ||
  (typeof item.permission === "string" ? [item.permission] : item.permission).some((one) => can(actor, one));

/** Only modules that already work are listed; each appears as it is delivered. */
const NAVIGATION: readonly { title?: string; items: readonly NavigationItem[] }[] = [
  {
    items: [
      { label: "Inicio", href: "/", icon: LayoutDashboardIcon },
      { label: "Reportes", href: "/reports", icon: ChartColumnIcon, permission: "reports.view" },
    ],
  },
  {
    title: "Ventas",
    items: [
      { label: "Boletas", href: "/notes", icon: ClipboardListIcon, permission: "notes.view" },
      { label: "Clientes", href: "/customers", icon: UsersRoundIcon, permission: "customers.view" },
    ],
  },
  {
    title: "Catálogo",
    items: [
      { label: "Productos", href: "/products", icon: PackageIcon, permission: "catalog.view" },
      { label: "Precios", href: "/prices", icon: TagsIcon, permission: "catalog.view" },
      { label: "Campañas", href: "/campaigns", icon: SproutIcon, permission: "catalog.view" },
    ],
  },
  {
    title: "Inventario",
    items: [
      { label: "Stock", href: "/inventory", icon: BoxesIcon, permission: "inventory.view" },
      {
        label: "Retiros",
        href: "/inventory/withdrawals",
        icon: PackageMinusIcon,
        permission: "inventory.view",
      },
      {
        label: "Traspasos",
        href: "/inventory/transfers",
        icon: ArrowLeftRightIcon,
        permission: "inventory.view",
      },
      { label: "Conteos", href: "/inventory/counts", icon: ClipboardCheckIcon, permission: "inventory.view" },
      { label: "Almacenes", href: "/warehouses", icon: WarehouseIcon, permission: "inventory.view" },
      {
        label: "Compras",
        href: "/inventory/purchases",
        icon: ShoppingCartIcon,
        permission: "purchases.manage",
      },
      {
        label: "Proveedores",
        href: "/inventory/suppliers",
        icon: TruckIcon,
        permission: "purchases.manage",
      },
    ],
  },
  {
    title: "Cobranzas",
    items: [
      { label: "Cobros", href: "/payments", icon: WalletIcon, permission: "payments.manage" },
      { label: "Cobranza legal", href: "/payments/legal", icon: GavelIcon, permission: "legal.manage" },
      {
        label: "Estados de cuenta",
        href: "/statements",
        icon: ReceiptTextIcon,
        permission: "statements.view",
      },
      {
        label: "Importar planillas",
        href: "/imports",
        icon: FileSpreadsheetIcon,
        permission: "imports.manage",
      },
    ],
  },
  {
    title: "Viáticos",
    items: [
      {
        label: "Informes",
        href: "/travel",
        icon: ReceiptIcon,
        permission: ["travel.report", "travel.manage"],
      },
      { label: "Vehículos", href: "/travel/vehicles", icon: CarIcon, permission: "travel.manage" },
      {
        label: "Gastos de vehículos",
        href: "/travel/vehicle-costs",
        icon: WrenchIcon,
        permission: "travel.manage",
      },
      { label: "Límites mensuales", href: "/travel/limits", icon: GaugeIcon, permission: "travel.manage" },
    ],
  },
  {
    title: "Administración",
    items: [
      { label: "Usuarios", href: "/users", icon: UserCogIcon, permission: "users.manage" },
      {
        label: "Datos de la empresa",
        href: "/settings/company",
        icon: Building2Icon,
        permission: "company.manage",
      },
      { label: "Correos", href: "/settings/email", icon: MailIcon, permission: "company.manage" },
      { label: "Registro de cambios", href: "/audit", icon: HistoryIcon, permission: "audit.view" },
    ],
  },
];

export async function AppNavigation() {
  const actor = await requireActor({ allowPendingPasswordChange: true });
  // Icons are rendered here: a component can't be passed to a client component, an element can.
  const sections: NavigationSection[] = NAVIGATION.map(({ title, items }) => ({
    title,
    links: items
      .filter((item) => allowed(actor, item))
      .map(({ label, href, icon: Icon }) => ({
        label,
        href,
        icon: <Icon className="size-[1.1rem]" aria-hidden />,
      })),
  })).filter((section) => section.links.length > 0);
  return <NavigationLinks sections={sections} />;
}

/** The sections while the permissions load, laid out like `NavigationLinks` in the sidebar's colors. */
export function AppNavigationSkeleton() {
  return (
    <div className="flex flex-col gap-5 px-3 py-2" aria-hidden>
      {NAVIGATION.map(({ title, items }, section) => (
        <div key={section} className="flex flex-col gap-0.5">
          {title && (
            <div className="px-3 pb-1">
              <Skeleton className="h-2.5 w-16 bg-sidebar-accent/70" />
            </div>
          )}
          {items.map(({ href }) => (
            <div key={href} className="flex h-9 items-center gap-3 px-3">
              <Skeleton className="size-[1.1rem] shrink-0 bg-sidebar-accent" />
              <Skeleton className="h-3.5 w-24 bg-sidebar-accent" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export async function AppUserMenu({ placement }: { placement: UserMenuPlacement }) {
  const user = await getCurrentUser();
  if (!user) return null;
  return <UserMenu name={user.actor.name} roleLabel={ROLE_LABELS[user.actor.role]} placement={placement} />;
}
