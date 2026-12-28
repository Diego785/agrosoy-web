import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NewLegalCase, NewLegalCaseSkeleton } from "@/modules/legal-collection/presentation/legal-pages";
import { LEGAL_CASES_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Registrar en cobranza legal" };

export default function NewLegalCasePage({ searchParams }: PageProps<"/payments/legal/new">) {
  return (
    <>
      <PageHeader
        back={{ href: LEGAL_CASES_PATH, label: "Cobranza legal" }}
        title="Registrar en cobranza legal"
      />
      <FreshForm>
        <Suspense fallback={<NewLegalCaseSkeleton />}>
          <RequirePermission permission="legal.register">
            <NewLegalCase searchParams={searchParams} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
