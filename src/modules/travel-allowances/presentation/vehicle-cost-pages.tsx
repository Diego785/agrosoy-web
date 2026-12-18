import { ReceiptIcon, WrenchIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PhotoButtons } from "@/modules/files/presentation/photo-buttons";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { reportPath } from "@/modules/reporting/presentation/report-routes";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { todayInBolivia } from "@/shared/presentation/business-date";
import { EmptyState } from "@/shared/presentation/empty-state";
import { formatDate, formatMoney } from "@/shared/presentation/format";
import { CardListSkeleton, FieldsSkeleton, Loading, Skeleton } from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import { buttonVariants } from "@/shared/presentation/ui/button";
import {
  getVehicleCost,
  listVehicleCosts,
  vehicleCostFormOptions,
  type VehicleCostRow,
} from "../application/vehicle-cost-use-cases";
import { attachVehicleCostReceiptAction, removeVehicleCostReceiptAction } from "./travel-actions";
import { vehicleCostDeps } from "./travel-deps";
import { CATEGORY_LABELS } from "./travel-labels";
import { expenseReportPath, vehicleCostPath, vehicleCostReceiptPath } from "./travel-routes";
import { RemoveVehicleCostButton, VehicleCostForm } from "./vehicle-cost-forms";

const deps = () => vehicleCostDeps(getDb());
const bs = (amount: string) => `Bs ${formatMoney(amount)}`;

function Photo({ row }: { row: VehicleCostRow }) {
  const receipt =
    row.source === "direct" && row.receiptId ? vehicleCostReceiptPath(row.id, row.receiptId) : null;
  return receipt ? (
    <a
      href={receipt}
      target="_blank"
      rel="noopener"
      className="relative size-16 shrink-0 overflow-hidden rounded-md border bg-muted"
    >
      {/* Not optimized: the photo is behind the session, and it is already reduced (D67). */}
      <Image src={receipt} alt="Factura" fill unoptimized sizes="4rem" className="object-cover" />
    </a>
  ) : (
    <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground">
      <ReceiptIcon className="size-5" aria-label="Sin foto" />
    </span>
  );
}

function CostItem({ row }: { row: VehicleCostRow }) {
  const details = [CATEGORY_LABELS[row.category], row.controlCode && `N° ${row.controlCode}`].filter(Boolean);
  const label = `el gasto de ${row.vehicle.name} del ${formatDate(row.costDate)}`;
  return (
    <li className="flex gap-3 p-4">
      {row.source === "direct" ? <Photo row={row} /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">
              <span className="tabular-nums">{formatDate(row.costDate)}</span> · {row.vehicle.name}
            </p>
            <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>
            {row.description && <p className="text-sm">{row.description}</p>}
            <p className="text-xs text-muted-foreground">
              {row.source === "direct" ? (
                `Registrado por ${row.recorded.byName ?? "administración"}`
              ) : (
                <>
                  En el viático de{" "}
                  <Link href={expenseReportPath(row.reportId)} className="underline underline-offset-2">
                    {row.technicianName}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="font-medium tabular-nums">{bs(row.amount)}</span>
            {row.source === "report" && row.paidBy === "technician" ? (
              <Badge variant="neutral">Con viáticos</Badge>
            ) : (
              <Badge variant="neutral">Pagó Agrosoil</Badge>
            )}
          </div>
        </div>
        {row.source === "direct" && (
          <div className="flex flex-wrap items-center gap-2">
            <PhotoButtons
              hasPhoto={row.receiptId !== null}
              upload={attachVehicleCostReceiptAction.bind(null, row.id)}
              remove={removeVehicleCostReceiptAction.bind(null, row.id)}
              removeLabel="Quitar foto"
            />
            <Link href={vehicleCostPath(row.id)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Editar
            </Link>
            <RemoveVehicleCostButton costId={row.id} label={label} />
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Every vehicle cost in one place, as administration asked (17 December): the ones recorded here and
 * the ones that came in allowance reports, which are changed in their report.
 */
export async function VehicleCostsList() {
  const actor = await requireActor();
  const rows = await listVehicleCosts(deps(), actor);
  if (rows.length === 0) {
    return (
      <EmptyState icon={<WrenchIcon />} title="Todavía no hay gastos de vehículos">
        Registra aquí el mantenimiento y los accesorios que Agrosoil paga directamente. Los que vienen en los
        viáticos aparecen solos cuando el informe se envía.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Los que vienen de un viático se corrigen en su informe. El{" "}
        <Link href={reportPath("vehicle-costs")} className="underline underline-offset-2">
          reporte 15
        </Link>{" "}
        los suma por vehículo y mes.
      </p>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
        {rows.map((row) => (
          <CostItem key={`${row.source}-${row.source === "direct" ? row.id : row.expenseId}`} row={row} />
        ))}
      </ul>
    </div>
  );
}

export function VehicleCostsListSkeleton() {
  return (
    <Loading label="Cargando gastos de vehículos">
      <CardListSkeleton rows={4} lines={2} />
    </Loading>
  );
}

export async function NewVehicleCost() {
  const actor = await requireActor();
  const { vehicles } = await vehicleCostFormOptions(deps(), actor);
  return <VehicleCostForm vehicles={vehicles} today={todayInBolivia()} />;
}

export async function EditVehicleCost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const cost = await getVehicleCost(deps(), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const { vehicles } = await vehicleCostFormOptions(deps(), actor, cost.vehicle.id);
  return <VehicleCostForm cost={cost} vehicles={vehicles} today={todayInBolivia()} />;
}

export function VehicleCostFormSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <div
        aria-hidden
        className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
      >
        <div className="flex flex-col gap-4 p-5">
          <FieldsSkeleton rows={[2, 2, 2]} />
        </div>
        <div className="flex gap-3 bg-muted/30 px-5 py-4">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </Loading>
  );
}
