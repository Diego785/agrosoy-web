import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { NewLegalCase, NewLegalCaseSkeleton } from "@/modules/legal-collection/presentation/legal-pages";
import { LEGAL_CASES_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Abrir caso" };

export default function NewLegalCasePage({ searchParams }: PageProps<"/payments/legal/new">) {
  return (
    <>
      <PageHeader back={{ href: LEGAL_CASES_PATH, label: "Cobranza legal" }} title="Abrir caso" />
      <FreshForm>
        <Suspense fallback={<NewLegalCaseSkeleton />}>
          <RequirePermission permission="legal.manage">
            <NewLegalCase searchParams={searchParams} />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
