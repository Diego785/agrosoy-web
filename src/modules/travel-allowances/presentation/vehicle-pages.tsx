import { CarIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { isDomainError } from "@/shared/domain/domain-error";
import { getDb } from "@/shared/infrastructure/db/client";
import { EmptyState } from "@/shared/presentation/empty-state";
import { formatMoney, formatMonth } from "@/shared/presentation/format";
import { CardField, CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import {
  CardListSkeleton,
  FieldsSkeleton,
  Loading,
  Skeleton,
  TableSkeleton,
} from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import { Money } from "@/shared/domain/money";
import { listMonthlyLimits } from "../application/monthly-limits";
import type { Vehicle } from "../application/travel-ports";
import { getVehicle, listVehicles, vehicleFormOptions } from "../application/vehicle-use-cases";
import { monthlyLimitDeps, vehicleDeps } from "./travel-deps";
import { editVehiclePath } from "./travel-routes";
import { MonthlyLimitForm, VehicleForm, VehicleStatusButton } from "./vehicle-forms";

const deps = () => vehicleDeps(getDb());

function personName(vehicle: Vehicle) {
  if (!vehicle.personInCharge) return <span className="text-muted-foreground">Sin encargado</span>;
  return vehicle.personInCharge.isActive
    ? vehicle.personInCharge.name
    : `${vehicle.personInCharge.name} (desactivado)`;
}

function StatusBadge({ vehicle }: { vehicle: Vehicle }) {
  return vehicle.isActive ? (
    <Badge variant="success">Activo</Badge>
  ) : (
    <Badge variant="neutral">Desactivado</Badge>
  );
}

export async function VehiclesTable() {
  const actor = await requireActor();
  const vehicles = await listVehicles(deps(), actor);
  if (vehicles.length === 0) {
    return (
      <EmptyState icon={<CarIcon />} title="Todavía no hay vehículos">
        Crea cada vehículo con su placa y su encargado, para anotar su mantenimiento y sus accesorios.
      </EmptyState>
    );
  }
  const name = (vehicle: Vehicle) => (
    <Link
      href={editVehiclePath(vehicle.id)}
      className="font-medium group-hover:text-primary after:absolute after:inset-0"
    >
      {vehicle.name}
    </Link>
  );
  return (
    <>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Vehículo</TableHead>
              <TableHead>Encargado</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Abrir</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vehicles.map((vehicle) => (
              <TableRow key={vehicle.id} className="group relative">
                <TableCell>{name(vehicle)}</TableCell>
                <TableCell>{personName(vehicle)}</TableCell>
                <TableCell>
                  <StatusBadge vehicle={vehicle} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <ChevronRightIcon
                    className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Vehículos">
        {vehicles.map((vehicle) => (
          <CardListItem key={vehicle.id} className="relative gap-2">
            <div className="flex items-center gap-3">
              <span className="flex min-w-0 flex-1 items-center">{name(vehicle)}</span>
              <StatusBadge vehicle={vehicle} />
            </div>
            <CardField label="Encargado">{personName(vehicle)}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

export function VehiclesTableSkeleton() {
  return (
    <Loading label="Cargando vehículos">
      <TableSkeleton
        rows={3}
        columns={[
          { shape: "text" },
          { shape: "text" },
          { shape: "badge" },
          { shape: "chevron", className: "w-10" },
        ]}
      />
      <CardListSkeleton rows={3} lines={1} />
    </Loading>
  );
}

export async function NewVehicle() {
  const actor = await requireActor();
  const { people } = await vehicleFormOptions(deps(), actor);
  return <VehicleForm people={people} />;
}

export async function EditVehicle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const vehicle = await getVehicle(deps(), actor, id).catch((error: unknown) => {
    if (isDomainError(error) && (error.code === "NOT_FOUND" || error.code === "VALIDATION_FAILED"))
      notFound();
    throw error;
  });
  const { people } = await vehicleFormOptions(deps(), actor, vehicle);
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <VehicleForm vehicle={vehicle} people={people} />
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{vehicle.isActive ? "Desactivar" : "Desactivado"}</h3>
          <p className="text-sm text-muted-foreground">
            {vehicle.isActive
              ? "Deja de ofrecerse en los gastos; lo gastado en él se conserva."
              : "No se ofrece en los gastos. Reactívalo para volver a usarlo."}
          </p>
        </div>
        <VehicleStatusButton vehicle={vehicle} />
      </section>
    </div>
  );
}

export function VehicleFormSkeleton() {
  return (
    <Loading label="Cargando formulario">
      <div
        aria-hidden
        className="flex max-w-xl flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-xs"
      >
        <div className="flex flex-col gap-4 p-5">
          <FieldsSkeleton rows={[2]} />
        </div>
        <div className="flex gap-3 bg-muted/30 px-5 py-4">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </Loading>
  );
}

/** Each technician's monthly limit, with what their sent reports add up to this month. */
export async function MonthlyLimitsTable() {
  const actor = await requireActor();
  const { month, technicians } = await listMonthlyLimits(monthlyLimitDeps(getDb()), actor);
  if (technicians.length === 0) {
    return (
      <EmptyState icon={<CarIcon />} title="Todavía no hay técnicos">
        Los técnicos de venta activos aparecen aquí con su límite.
      </EmptyState>
    );
  }
  const remaining = (value: string) => {
    const amount = Money.parse(value, "BOB");
    return amount.isNegative() ? (
      <span className="font-medium text-destructive">
        Pasó por {formatMoney(amount.negate().toDecimalString())}
      </span>
    ) : (
      formatMoney(value)
    );
  };
  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Gastado en {formatMonth(month)}: lo que suman sus informes ya enviados, sin lo que pagó Agrosoil.
        Montos en Bs.
      </p>
      <WideOnly>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Técnico</TableHead>
              <TableHead>Límite mensual</TableHead>
              <TableHead className="text-right">Gastado</TableHead>
              <TableHead className="text-right">Queda</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {technicians.map((row) => (
              <TableRow key={row.technician.id}>
                <TableCell className="font-medium">{row.technician.name}</TableCell>
                <TableCell>
                  <MonthlyLimitForm
                    layout="table"
                    technicianId={row.technician.id}
                    technicianName={row.technician.name}
                    amount={row.limit}
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(row.spent)}</TableCell>
                <TableCell className="text-right tabular-nums">{remaining(row.remaining)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </WideOnly>
      <CardList label="Límites mensuales">
        {technicians.map((row) => (
          <CardListItem key={row.technician.id} className="gap-2">
            <span className="font-medium">{row.technician.name}</span>
            <MonthlyLimitForm
              layout="cards"
              technicianId={row.technician.id}
              technicianName={row.technician.name}
              amount={row.limit}
            />
            <CardField label="Gastado">{formatMoney(row.spent)}</CardField>
            <CardField label="Queda">{remaining(row.remaining)}</CardField>
          </CardListItem>
        ))}
      </CardList>
    </div>
  );
}

export function MonthlyLimitsTableSkeleton() {
  return (
    <Loading label="Cargando límites" className="max-w-3xl">
      <TableSkeleton
        rows={5}
        columns={[
          { shape: "text" },
          { shape: "text" },
          { shape: "short", align: "right" },
          { shape: "short", align: "right" },
        ]}
      />
      <CardListSkeleton rows={5} lines={2} />
    </Loading>
  );
}
