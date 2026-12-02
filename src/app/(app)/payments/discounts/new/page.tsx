import type { Metadata } from "next";
import { Suspense } from "react";
import { NewDiscount, PaymentFormSkeleton } from "@/modules/collections/presentation/collection-pages";
import { DISCOUNTS_PATH } from "@/modules/collections/presentation/collection-routes";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Registrar descuento" };

export default function NewDiscountPage({ searchParams }: PageProps<"/payments/discounts/new">) {
  return (
    <>
      <PageHeader back={{ href: DISCOUNTS_PATH, label: "Descuentos" }} title="Registrar descuento" />
      {/* Like the payment form, only the customer shows until one is chosen. */}
      <FreshForm>
        <Suspense fallback={<PaymentFormSkeleton />}>
          <RequirePermission permission="payments.manage">
            <NewDiscount searchParams={searchParams} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
