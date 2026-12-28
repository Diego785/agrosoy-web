import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NEW_VEHICLE_COST_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import {
  VehicleCostsList,
  VehicleCostsListSkeleton,
} from "@/modules/travel-allowances/presentation/vehicle-cost-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Gastos de vehículos" };

export default function VehicleCostsPage() {
  return (
    <>
      <PageHeader
        title="Gastos de vehículos"
        description="Mantenimiento y accesorios de cada vehículo: los que paga Agrosoil y los que vienen en los viáticos."
        actions={
          <Suspense>
            <RequirePermission permission="travel.manage" fallback={null}>
              <Link href={NEW_VEHICLE_COST_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Registrar gasto
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<VehicleCostsListSkeleton />}>
        <RequirePermission permission="travel.manage">
          <VehicleCostsList />
        </RequirePermission>
      </Suspense>
    </>
  );
}
