import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PAYMENTS_PATH } from "@/modules/collections/presentation/collection-routes";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import {
  LegalCasesTable,
  LegalCasesTableSkeleton,
} from "@/modules/legal-collection/presentation/legal-pages";
import { NEW_LEGAL_CASE_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { buttonVariants } from "@/shared/presentation/ui/button";

export const metadata: Metadata = { title: "Cobranza legal" };

export default function LegalCasesPage({ searchParams }: PageProps<"/payments/legal">) {
  return (
    <>
      <PageHeader
        back={{ href: PAYMENTS_PATH, label: "Cobros" }}
        title="Cobranza legal"
        description="Clientes en manos del departamento legal: el interés de los meses pasados, el acuerdo de pago y sus cuotas."
        actions={
          <Suspense>
            <RequirePermission permission="legal.manage" fallback={null}>
              <Link href={NEW_LEGAL_CASE_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Abrir caso
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<LegalCasesTableSkeleton />}>
        <RequirePermission permission="legal.manage">
          <LegalCasesTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
