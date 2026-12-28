"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { ActionResult } from "@/shared/presentation/action-result";
import { applyActionError } from "@/shared/presentation/form-errors";
import { resetOnLeave } from "@/shared/presentation/reset-on-leave";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/presentation/ui/alert-dialog";
import { Button } from "@/shared/presentation/ui/button";
import { Field, FieldError, FieldLabel } from "@/shared/presentation/ui/field";
import { Textarea } from "@/shared/presentation/ui/textarea";
import { cn } from "@/shared/presentation/utils";
import {
  cancelAgreementAction,
  closeLegalCaseAction,
  removeLegalCaseAction,
  voidInterestAction,
} from "./legal-actions";
import { LEGAL_CASES_PATH } from "./legal-routes";

/** A button that asks for a reason before running an action. */
function ReasonButton({
  label,
  title,
  description,
  confirm,
  done,
  destructive,
  href,
  run,
}: {
  label: string;
  title: string;
  description: string;
  confirm: string;
  done: string;
  destructive?: boolean;
  /** Where to go afterwards; without it, the page refreshes. */
  href?: string;
  run: (input: { reason: string }) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isWorking, startWorking] = useTransition();
  const form = useForm<{ reason: string }>({ defaultValues: { reason: "" } });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) =>
    startWorking(async () => {
      const result = await run(values);
      if (!result.ok) return applyActionError(form, result.error);
      setOpen(false);
      toast.success(done);
      if (href) router.push(href);
      else router.refresh();
    }),
  );

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(destructive && "text-destructive hover:bg-destructive/10 hover:text-destructive")}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !isWorking && setOpen(next)}>
        <AlertDialogContent>
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>{title}</AlertDialogTitle>
              <AlertDialogDescription>{description}</AlertDialogDescription>
            </AlertDialogHeader>
            <Field data-invalid={!!errors.reason}>
              <FieldLabel htmlFor="reason">Motivo</FieldLabel>
              <Textarea id="reason" aria-invalid={!!errors.reason} {...form.register("reason")} />
              <FieldError errors={[errors.reason ?? errors.root]} />
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isWorking}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                type="submit"
                variant={destructive ? "destructive" : "default"}
                disabled={isWorking}
              >
                {confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export const CancelAgreementButton = resetOnLeave(function CancelAgreementButton({
  caseId,
}: {
  caseId: string;
}) {
  return (
    <ReasonButton
      label="Anular acuerdo"
      title="¿Anular el acuerdo de pago?"
      description="Lo pagado queda como está. Se quita el interés del acuerdo de los días que todavía no pasaron. Desde hoy los pagos vuelven a cubrir primero el interés, y el interés corre otra vez por día sobre el capital que realmente debe."
      confirm="Anular acuerdo"
      done="Acuerdo anulado"
      destructive
      run={(input) => cancelAgreementAction(caseId, input)}
    />
  );
});

export const CloseCaseButton = resetOnLeave(function CloseCaseButton({ caseId }: { caseId: string }) {
  return (
    <ReasonButton
      label="Cerrar caso"
      title="¿Cerrar el caso?"
      description="Se cierra cuando sus campañas ya no deben nada. Queda en la lista como cerrado, con el motivo."
      confirm="Cerrar caso"
      done="Caso cerrado"
      run={(input) => closeLegalCaseAction(caseId, input)}
    />
  );
});

export const RemoveCaseButton = resetOnLeave(function RemoveCaseButton({ caseId }: { caseId: string }) {
  return (
    <ReasonButton
      label="Sacar de cobranza legal"
      title="¿Sacar al cliente de cobranza legal?"
      description="Para un caso abierto por error. La deuda vuelve al técnico como estaba; las deudas que se escribieron al abrirlo quedan como saldo inicial."
      confirm="Sacar de cobranza legal"
      done="El cliente salió de cobranza legal"
      destructive
      href={LEGAL_CASES_PATH}
      run={(input) => removeLegalCaseAction(caseId, input)}
    />
  );
});

export const VoidInterestButton = resetOnLeave(function VoidInterestButton({
  caseId,
  interestId,
}: {
  caseId: string;
  interestId: string;
}) {
  return (
    <ReasonButton
      label="Deshacer"
      title="¿Deshacer este interés?"
      description="Se anula el cargo y esos días vuelven a correr. Los pagos que ya lo cubrieron pasan a capital."
      confirm="Deshacer"
      done="Interés deshecho"
      destructive
      run={(input) => voidInterestAction(caseId, interestId, input)}
    />
  );
});
