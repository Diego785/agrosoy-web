import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomerFormSkeleton, NewCustomer } from "@/modules/customers/presentation/edit-customer";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Registrar cliente" };

export default function NewCustomerPage() {
  return (
    <>
      <PageHeader
        back={{ href: "/customers", label: "Clientes" }}
        title="Registrar cliente"
        description="El código se asigna automáticamente."
      />
      <FreshForm>
        <Suspense fallback={<CustomerFormSkeleton />}>
          <RequirePermission permission="customers.manage">
            <NewCustomer />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
