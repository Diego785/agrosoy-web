import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChargesTable, ChargesTableSkeleton } from "@/modules/collections/presentation/collection-pages";
import { NEW_DISCOUNT_PATH, PAYMENTS_PATH } from "@/modules/collections/presentation/collection-routes";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Descuentos" };

export default function DiscountsPage({ searchParams }: PageProps<"/payments/discounts">) {
  return (
    <>
      <PageHeader
        back={{ href: PAYMENTS_PATH, label: "Cobros" }}
        title="Descuentos"
        description="Lo que se le descuenta a un cliente de su interés o de su capital, en casos acordados, siempre con su motivo."
        actions={
          <Suspense>
            <RequirePermission permission="payments.manage" fallback={null}>
              <Link href={NEW_DISCOUNT_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Registrar descuento
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<ChargesTableSkeleton />}>
        <RequirePermission permission="payments.manage">
          <ChargesTable searchParams={searchParams} of="discounts" />
        </RequirePermission>
      </Suspense>
    </>
  );
}
