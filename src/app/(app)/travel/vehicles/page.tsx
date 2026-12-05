import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NEW_VEHICLE_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { VehiclesTable, VehiclesTableSkeleton } from "@/modules/travel-allowances/presentation/vehicle-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Vehículos" };

export default function VehiclesPage() {
  return (
    <>
      <PageHeader
        title="Vehículos"
        description="Cada vehículo con su encargado; su mantenimiento y accesorios se suman por mes."
        actions={
          <Suspense>
            <RequirePermission permission="travel.manage" fallback={null}>
              <Link href={NEW_VEHICLE_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Crear vehículo
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<VehiclesTableSkeleton />}>
        <RequirePermission permission="travel.manage">
          <VehiclesTable />
        </RequirePermission>
      </Suspense>
    </>
  );
}
