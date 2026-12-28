import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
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
        title="Cobranza legal"
        description="Clientes en manos del departamento legal: capital, interés por día, pagos y acuerdos."
        actions={
          <Suspense>
            <RequirePermission permission="legal.register" fallback={null}>
              <Link href={NEW_LEGAL_CASE_PATH} className={buttonVariants()}>
                <PlusIcon aria-hidden />
                Registrar cliente
              </Link>
            </RequirePermission>
          </Suspense>
        }
      />
      <Suspense fallback={<LegalCasesTableSkeleton />}>
        <RequirePermission permission="legal.view">
          <LegalCasesTable searchParams={searchParams} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
