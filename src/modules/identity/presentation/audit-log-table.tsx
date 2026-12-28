import { HistoryIcon } from "lucide-react";
import { getDb } from "@/shared/infrastructure/db/client";
import { EmptyState } from "@/shared/presentation/empty-state";
import { formatDateTime } from "@/shared/presentation/format";
import { Badge } from "@/shared/presentation/ui/badge";
import { CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { ListPages, listHref, pageRows } from "@/shared/presentation/list-pages";
import { ROLE_LABELS } from "@/shared/presentation/role-labels";
import { ListFooterSkeleton, Loading, Skeleton, TableSkeleton } from "@/shared/presentation/skeletons";
import { isRole } from "@/shared/domain/role";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import { listAuditEntries } from "../application/audit-use-cases";
import type { AuditLogEntry } from "../application/ports";
import { drizzleAuditLogReader } from "../infrastructure/drizzle-audit-log-reader";
import { requireActor } from "./current-user";
import { AUDIT_PATH } from "./identity-routes";

/** How each recorded action reads. Unknown actions (from future modules) show their code. */
const ACTION_LABELS: Record<string, string> = {
  "identity.create_user": "Creó el usuario",
  "identity.update_user": "Editó al usuario",
  "identity.reset_password": "Restableció la contraseña de",
  "identity.deactivate_user": "Desactivó al usuario",
  "identity.reactivate_user": "Reactivó al usuario",
  "identity.change_own_password": "Cambió su contraseña",
  "identity.update_permissions": "Cambió los permisos de",
  "customers.register": "Registró al cliente",
  "customers.update": "Editó al cliente",
  "customers.create_zone": "Agregó la zona",
  "customers.deactivate": "Desactivó al cliente",
  "customers.reactivate": "Reactivó al cliente",
  "customers.add_property": "Agregó una propiedad a",
  "customers.remove_property": "Quitó una propiedad de",
  "customers.add_receiver": "Agregó una persona autorizada a",
  "customers.remove_receiver": "Quitó una persona autorizada de",
  "customers.link_name": "Agregó un nombre de planilla a",
  "customers.unlink_name": "Quitó un nombre de planilla de",
  "customers.assign_technician": "Cambió el técnico de venta de",
  "customers.rename_zone": "Renombró la zona",
  "customers.deactivate_zone": "Desactivó la zona",
  "customers.reactivate_zone": "Reactivó la zona",
  "migration.import_sheet": "Importó la hoja",
  "migration.convert_customers": "Pasó al sistema los clientes de la hoja",
  "migration.convert_products": "Pasó al sistema los productos de la hoja",
  "migration.convert_sales": "Pasó al sistema las ventas y pagos de la hoja",
  "migration.undo_sales": "Deshizo el paso de ventas y pagos de la hoja",
  "migration.correct_sheet_entry": "Corrigió un pago o devolución de la hoja",
  "settings.update_company": "Actualizó los datos de la empresa",
  "campaigns.create": "Creó la campaña",
  "campaigns.update": "Editó la campaña",
  "campaigns.close": "Cerró la campaña",
  "campaigns.reopen": "Reabrió la campaña",
  "campaigns.extend_due_date": "Dio más plazo de pago a",
  "campaigns.remove_extension": "Quitó el plazo extra de",
  "catalog.create_product": "Creó el producto",
  "catalog.update_product": "Editó el producto",
  "catalog.add_presentation": "Agregó una presentación a",
  "catalog.deactivate_product": "Desactivó el producto",
  "catalog.reactivate_product": "Reactivó el producto",
  "catalog.deactivate_presentation": "Desactivó una presentación de",
  "catalog.reactivate_presentation": "Reactivó una presentación de",
  "catalog.create_line": "Agregó la línea",
  "catalog.update_line": "Editó la línea",
  "catalog.deactivate_line": "Desactivó la línea",
  "catalog.reactivate_line": "Reactivó la línea",
  "catalog.save_prices": "Actualizó precios de referencia",
  "migration.import_product_list": "Importó la lista de productos",
  "sales.create_draft": "Creó un borrador de boleta",
  "sales.update_draft": "Editó un borrador de boleta",
  "sales.discard_draft": "Descartó un borrador de boleta",
  "sales.confirm": "Confirmó la boleta N.º",
  "sales.void": "Anuló la boleta N.º",
  "sales.correct_imported_note": "Corrigió la boleta",
  "sales.correct_note": "Corrigió la boleta",
  "sales.set_next_number": "Fijó la numeración de boletas desde el N.º",
  "sales.register_return": "Registró la devolución N.º",
  "sales.register_transfer": "Registró el traspaso N.º",
  "sales.set_invoice": "Anotó la factura de la boleta N.º",
  "sales.clear_invoice": "Quitó la factura de la boleta N.º",
  "sales.attach_signed_copy": "Subió la foto firmada de la boleta N.º",
  "sales.remove_signed_copy": "Quitó la foto firmada de la boleta N.º",
  "collections.record_payment": "Registró el recibo N.º",
  "collections.void_payment": "Anuló el recibo N.º",
  "collections.attach_payment_proof": "Subió el comprobante del recibo N.º",
  "collections.remove_payment_proof": "Quitó el comprobante del recibo N.º",
  "travel.create_report": "Creó el informe de viáticos de",
  "travel.update_report": "Editó el informe de viáticos de",
  "travel.delete_report": "Eliminó el borrador de viáticos de",
  "travel.add_expense": "Agregó un gasto al informe de viáticos de",
  "travel.update_expense": "Editó un gasto del informe de viáticos de",
  "travel.remove_expense": "Quitó un gasto del informe de viáticos de",
  "travel.attach_receipt": "Subió una factura al informe de viáticos de",
  "travel.remove_receipt": "Quitó una factura del informe de viáticos de",
  "travel.submit_report": "Envió el informe de viáticos de",
  "travel.approve_report": "Aprobó el informe de viáticos de",
  "travel.return_report": "Devolvió el informe de viáticos de",
  "travel.pay_report": "Pagó el informe de viáticos de",
  "travel.create_vehicle": "Creó el vehículo",
  "travel.update_vehicle": "Editó el vehículo",
  "travel.deactivate_vehicle": "Desactivó el vehículo",
  "travel.reactivate_vehicle": "Reactivó el vehículo",
  "travel.record_vehicle_cost": "Registró un gasto del vehículo",
  "travel.update_vehicle_cost": "Editó un gasto del vehículo",
  "travel.remove_vehicle_cost": "Quitó un gasto del vehículo",
  "travel.attach_vehicle_cost_receipt": "Subió la factura de un gasto del vehículo",
  "travel.remove_vehicle_cost_receipt": "Quitó la factura de un gasto del vehículo",
  "travel.set_monthly_limit": "Fijó el límite mensual de viáticos de",
  "legal.open_case": "Pasó a cobranza legal a",
  "legal.add_accounts": "Agregó una deuda al caso legal de",
  "legal.remove_campaign": "Quitó una campaña del caso legal de",
  "legal.update_case": "Editó el caso legal de",
  "legal.close_case": "Cerró el caso legal de",
  "legal.remove_case": "Sacó de cobranza legal a",
  "legal.set_interest_days": "Cambió desde o hasta cuándo corre el interés legal de",
  "legal.charge_interest": "Cargó interés de cobranza legal a",
  "legal.waive_interest": "Condonó interés de cobranza legal a",
  "legal.void_interest": "Deshizo un interés de cobranza legal de",
  "legal.record_agreement": "Registró el acuerdo de pago de",
  "legal.cancel_agreement": "Anuló el acuerdo de pago de",
  "legal.attach_memorial": "Subió la foto del memorial de",
  "legal.remove_memorial": "Quitó la foto del memorial de",
  "collections.record_charge": "Registró un cargo a",
  "collections.void_charge": "Anuló un cargo de",
  "collections.record_discount": "Registró un descuento a",
  "inventory.create_warehouse": "Creó el almacén",
  "inventory.update_warehouse": "Editó el almacén",
  "inventory.deactivate_warehouse": "Desactivó el almacén",
  "inventory.reactivate_warehouse": "Reactivó el almacén",
  "inventory.set_start": "Fijó desde cuándo rige el inventario",
  "inventory.open_count": "Abrió un conteo en",
  "inventory.submit_count": "Terminó el conteo de",
  "inventory.reopen_count": "Pidió volver a contar",
  "inventory.approve_count": "Aprobó el conteo de",
  "inventory.cancel_count": "Anuló el conteo de",
  "inventory.correct_lot_expiry": "Corrigió el vencimiento de",
  "inventory.record_withdrawal": "Registró un retiro de",
  "inventory.record_withdrawal_return": "Registró una devolución de retiro de",
  "inventory.confirm_withdrawal": "Confirmó un retiro de",
  "inventory.void_withdrawal": "Anuló un retiro de",
  "inventory.ship_transfer": "Envió un traspaso",
  "inventory.receive_transfer": "Recibió un traspaso",
  "inventory.void_transfer": "Anuló un traspaso",
  "inventory.set_minimum": "Cambió un stock mínimo en",
  "purchases.create_supplier": "Agregó al proveedor",
  "purchases.update_supplier": "Editó al proveedor",
  "purchases.deactivate_supplier": "Desactivó al proveedor",
  "purchases.reactivate_supplier": "Reactivó al proveedor",
  "purchases.record_purchase": "Registró una compra a",
  "purchases.void_purchase": "Anuló una compra a",
  "collections.void_discount": "Anuló un descuento de",
  "collections.record_opening_balance": "Registró el saldo inicial de",
  "collections.void_opening_balance": "Anuló el saldo inicial de",
  "collections.set_daily_rate": "Registró el tipo de cambio del día",
  "collections.set_next_receipt_number": "Fijó la numeración de recibos desde el N.º",
  "collections.follow_official_rate": "Activó «Seguir el oficial» en el tipo de cambio",
  "collections.stop_official_rate": "Desactivó «Seguir el oficial» en el tipo de cambio",
  "collections.adopt_official_rate": "Tomó el tipo de cambio oficial del",
  "collections.set_interest": "Configuró el interés por mora:",
  "collections.charge_interest": "Cargó interés por mora a",
  "collections.waive_interest": "Descartó el interés por mora de",
};

export async function AuditLogTable({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const actor = await requireActor();
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const list = await listAuditEntries({ auditLog: drizzleAuditLogReader(getDb()) }, actor, {
    page: first(params.page),
    pages: first(params.pages),
  });
  const { items } = list;

  if (items.length === 0) {
    return <EmptyState icon={<HistoryIcon />} title="Todavía no hay cambios registrados" />;
  }
  return (
    <div className="flex flex-col gap-4">
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Fecha y hora</TableHead>
              <TableHead className="w-48">Usuario</TableHead>
              <TableHead className="w-32">Área</TableHead>
              <TableHead>Cambio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows(list).map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="text-xs text-muted-foreground tabular-nums">
                  {formatDateTime(entry.occurredAt)}
                </TableCell>
                <TableCell>
                  <ActorName entry={entry} />
                </TableCell>
                <TableCell>
                  <AreaBadge action={entry.action} />
                </TableCell>
                <TableCell className="whitespace-normal">
                  <ChangeDescription entry={entry} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Cambios">
        {items.map((entry) => (
          <CardListItem key={entry.id}>
            <div className="flex items-center justify-between gap-3">
              <AreaBadge action={entry.action} />
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDateTime(entry.occurredAt)}
              </span>
            </div>
            <span>
              <ChangeDescription entry={entry} />
            </span>
            <span className="text-xs">
              <ActorName entry={entry} />
            </span>
          </CardListItem>
        ))}
      </CardList>
      <ListPages
        list={list}
        href={(paging) => listHref(AUDIT_PATH, {}, paging)}
        noun={["cambio", "cambios"]}
      />
    </div>
  );
}

/** The change log while it loads, laid out like `AuditLogTable`. */
export function AuditLogTableSkeleton() {
  return (
    <Loading label="Cargando registro de cambios">
      <TableSkeleton
        columns={[
          { shape: "short", className: "w-44" },
          { shape: "text", className: "w-48" },
          { shape: "badge", className: "w-32" },
          { shape: "text" },
        ]}
      />
      {/* Built here instead of `CardListSkeleton`: each card starts with the area badge and the time. */}
      <ul aria-hidden className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs md:hidden">
        {Array.from({ length: 5 }, (_, row) => (
          <li key={row} className="flex flex-col gap-1.5 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
          </li>
        ))}
      </ul>
      <ListFooterSkeleton />
    </Loading>
  );
}

/** The part of the system an action belongs to, read from its code ("catalog.save_prices"). */
const AREA_LABELS: Record<string, string> = {
  identity: "Usuarios",
  customers: "Clientes",
  campaigns: "Campañas",
  catalog: "Catálogo",
  sales: "Boletas",
  collections: "Cobros",
  legal: "Cobranza legal",
  inventory: "Inventario",
  purchases: "Compras",
  migration: "Importación",
  settings: "Empresa",
  travel: "Viáticos",
};

function AreaBadge({ action }: { action: string }) {
  const area = action.split(".")[0] ?? "";
  return <Badge variant="neutral">{AREA_LABELS[area] ?? area}</Badge>;
}

/** What the system does by itself, with no user behind it (D42). */
const SYSTEM_ACTIONS = new Set(["collections.adopt_official_rate"]);

function ActorName({ entry }: { entry: AuditLogEntry }) {
  if (entry.actorName) return <span className="font-medium">{entry.actorName}</span>;
  return (
    <span className="text-muted-foreground">
      {SYSTEM_ACTIONS.has(entry.action) ? "Sistema" : "Instalación"}
    </span>
  );
}

function ChangeDescription({ entry }: { entry: AuditLogEntry }) {
  return (
    <>
      {ACTION_LABELS[entry.action] ?? entry.action}{" "}
      {entry.entityLabel && entry.action !== "identity.change_own_password" && (
        <span className="font-medium">
          {entry.entityType === "role" && isRole(entry.entityLabel)
            ? ROLE_LABELS[entry.entityLabel]
            : entry.entityLabel}
        </span>
      )}
    </>
  );
}
