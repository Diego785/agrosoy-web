import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { VEHICLES_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { NewVehicle, VehicleFormSkeleton } from "@/modules/travel-allowances/presentation/vehicle-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Crear vehículo" };

export default function NewVehiclePage() {
  return (
    <>
      <PageHeader back={{ href: VEHICLES_PATH, label: "Vehículos" }} title="Crear vehículo" />
      <FreshForm>
        <Suspense fallback={<VehicleFormSkeleton />}>
          <RequirePermission permission="travel.manage">
            <NewVehicle />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
