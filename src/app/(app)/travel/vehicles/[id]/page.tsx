import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { VEHICLES_PATH } from "@/modules/travel-allowances/presentation/travel-routes";
import { EditVehicle, VehicleFormSkeleton } from "@/modules/travel-allowances/presentation/vehicle-pages";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Editar vehículo" };

export default function EditVehiclePage({ params }: PageProps<"/travel/vehicles/[id]">) {
  return (
    <>
      <PageHeader back={{ href: VEHICLES_PATH, label: "Vehículos" }} title="Editar vehículo" />
      <FreshForm>
        <Suspense fallback={<VehicleFormSkeleton />}>
          <RequirePermission permission="travel.manage">
            <EditVehicle params={params} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
