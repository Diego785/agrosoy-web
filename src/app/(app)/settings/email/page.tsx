import type { Metadata } from "next";
import { Suspense } from "react";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { EmailSettings, EmailSettingsSkeleton } from "@/modules/notifications/presentation/email-settings";
import { PageHeader } from "@/shared/presentation/app-shell";

export const metadata: Metadata = { title: "Correos" };

export default function EmailSettingsPage() {
  return (
    <>
      <PageHeader title="Correos" description="El aviso diario de pendientes y lo que se envió." />
      <Suspense fallback={<EmailSettingsSkeleton />}>
        <RequirePermission permission="company.manage">
          <EmailSettings />
        </RequirePermission>
      </Suspense>
    </>
  );
}
