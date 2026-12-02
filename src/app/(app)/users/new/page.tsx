import type { Metadata } from "next";
import { Suspense } from "react";
import { NewUser, NewUserSkeleton } from "@/modules/identity/presentation/edit-user";
import { RequirePermission } from "@/modules/identity/presentation/require-permission";
import { PageHeader } from "@/shared/presentation/app-shell";
import { FreshForm } from "@/shared/presentation/fresh-form";

export const metadata: Metadata = { title: "Crear usuario" };

export default function NewUserPage() {
  return (
    <>
      <PageHeader
        back={{ href: "/users", label: "Usuarios" }}
        title="Crear usuario"
        description="El sistema genera una contraseña temporal."
      />
      <FreshForm>
        <Suspense fallback={<NewUserSkeleton />}>
          <RequirePermission permission="users.manage">
            <NewUser />
          </RequirePermission>
        </Suspense>
      </FreshForm>
    </>
  );
}
