import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { LegalCaseSkeleton, LegalCaseView } from "@/modules/legal-collection/presentation/legal-pages";
import { LEGAL_CASES_PATH } from "@/modules/legal-collection/presentation/legal-routes";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Caso de cobranza legal" };

export default function LegalCasePage({ params }: PageProps<"/payments/legal/[id]">) {
  return (
    <>
      <PageHeader back={{ href: LEGAL_CASES_PATH, label: "Cobranza legal" }} title="Caso de cobranza legal" />
      <Suspense fallback={<LegalCaseSkeleton />}>
        <RequirePermission permission="legal.manage">
          <LegalCaseView params={params} />
        </RequirePermission>
      </Suspense>
    </>
  );
}
