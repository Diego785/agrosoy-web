import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { VEHICLE_COSTS_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import {
  NewVehicleCost,
  VehicleCostFormSkeleton,
} from "@/modules/travel-allowances/presentation/vehicle-cost-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Registrar gasto de vehículo" };

export default function NewVehicleCostPage() {
  return (
    <>
      <PageHeader
        back={{ href: VEHICLE_COSTS_PATH, label: "Gastos de vehículos" }}
        title="Registrar gasto de vehículo"
      />
      <FreshForm>
        <Suspense fallback={<VehicleCostFormSkeleton />}>
          <RequirePermission permission="travel.manage">
            <NewVehicleCost />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
