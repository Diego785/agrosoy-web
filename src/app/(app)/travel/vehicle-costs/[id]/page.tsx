import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { VEHICLE_COSTS_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import {
  EditVehicleCost,
  VehicleCostFormSkeleton,
} from "@/modules/travel-allowances/presentation/vehicle-cost-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Editar gasto de vehículo" };

export default function EditVehicleCostPage({ params }: PageProps<"/travel/vehicle-costs/[id]">) {
  return (
    <>
      <PageHeader
        back={{ href: VEHICLE_COSTS_PATH, label: "Gastos de vehículos" }}
        title="Editar gasto de vehículo"
      />
      <FreshForm>
        <Suspense fallback={<VehicleCostFormSkeleton />}>
          <RequirePermission permission="travel.manage">
            <EditVehicleCost params={params} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
