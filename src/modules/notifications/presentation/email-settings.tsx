import { MailCheckIcon, MailIcon, MailXIcon } from "lucide-react";
import { requireActor } from "@/modules/identity/presentation/current-user";
import { EmptyState } from "@/shared/presentation/empty-state";
import { formatDateTime } from "@/shared/presentation/format";
import { CardList, CardListItem, WideOnly } from "@/shared/presentation/responsive-list";
import { Loading, Skeleton, TableSkeleton } from "@/shared/presentation/skeletons";
import { Badge } from "@/shared/presentation/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/presentation/ui/table";
import { emailOverview } from "../application/email-use-cases";
import type { SentEmail } from "../application/notification-ports";
import { DAILY_EMAIL_HOUR } from "../domain/daily-email";
import { notificationDeps } from "./notification-deps";
import { TestEmailButton } from "./test-email-button";

const STATUS: Record<SentEmail["status"], { label: string; variant: "success" | "warning" | "destructive" }> =
  {
    sent: { label: "Enviado", variant: "success" },
    sending: { label: "Enviando", variant: "warning" },
    failed: { label: "Con error", variant: "destructive" },
  };

function EmailStatus({ email }: { email: SentEmail }) {
  const { label, variant } = STATUS[email.status];
  return <Badge variant={variant}>{label}</Badge>;
}

const kindText = (email: SentEmail) => (email.kind === "test" ? "Prueba" : "Diario");

/** Whether email is set up, the test button, and the latest emails with how each went (D66). */
export async function EmailSettings() {
  const actor = await requireActor();
  const { from, emails } = await emailOverview(notificationDeps(), actor);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs sm:flex-row sm:items-center">
        <span
          className={
            from
              ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-success/12 text-success"
              : "flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
          }
        >
          {from ? (
            <MailCheckIcon className="size-5" aria-hidden />
          ) : (
            <MailXIcon className="size-5" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          {from ? (
            <>
              <p className="font-medium">Los correos salen de {from}</p>
              <p className="text-muted-foreground">
                Cada día a las {DAILY_EMAIL_HOUR}:00, a quien tenga algo pendiente y un correo real en
                Usuarios.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">Sin cuenta de correo</p>
              <p className="text-muted-foreground">
                Los pendientes se ven en Inicio. Para enviarlos por correo, SolutionTech configura la cuenta
                en el servidor.
              </p>
            </>
          )}
        </div>
        <TestEmailButton disabled={!from} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Últimos correos</h2>
        {emails.length === 0 ? (
          <EmptyState icon={<MailIcon />} title="Todavía no se envió ningún correo" />
        ) : (
          <>
            <WideOnly>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-40">Fecha y hora</TableHead>
                    <TableHead className="w-24">Tipo</TableHead>
                    <TableHead>Para</TableHead>
                    <TableHead>Asunto</TableHead>
                    <TableHead className="w-28">Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emails.map((email) => (
                    <TableRow key={email.id}>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(email.createdAt)}
                      </TableCell>
                      <TableCell>{kindText(email)}</TableCell>
                      <TableCell>
                        <span className="block font-medium">{email.userName ?? "—"}</span>
                        <span className="block text-xs text-muted-foreground">{email.toAddress}</span>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {email.subject ?? "—"}
                        {email.error && <span className="block text-xs text-destructive">{email.error}</span>}
                      </TableCell>
                      <TableCell>
                        <EmailStatus email={email} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </WideOnly>
            <CardList label="Últimos correos">
              {emails.map((email) => (
                <CardListItem key={email.id}>
                  <div className="flex items-center justify-between gap-3">
                    <EmailStatus email={email} />
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(email.createdAt)}
                    </span>
                  </div>
                  <span className="font-medium">
                    {kindText(email)} · {email.userName ?? email.toAddress}
                  </span>
                  <span className="text-sm">{email.subject ?? "—"}</span>
                  {email.error && <span className="text-xs text-destructive">{email.error}</span>}
                </CardListItem>
              ))}
            </CardList>
          </>
        )}
      </section>
    </div>
  );
}

export function EmailSettingsSkeleton() {
  return (
    <Loading label="Cargando correos" className="max-w-4xl gap-6">
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-5 w-36" />
      <TableSkeleton
        columns={[
          { shape: "short", className: "w-40" },
          { shape: "short", className: "w-24" },
          { shape: "stacked" },
          { shape: "text" },
          { shape: "badge", className: "w-28" },
        ]}
      />
    </Loading>
  );
}
