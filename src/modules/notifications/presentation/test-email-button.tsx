"use client";

import { SendIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/shared/presentation/error-messages";
import { Button } from "@/shared/presentation/ui/button";
import { sendTestEmailAction } from "./email-actions";

/** Sends the signed-in administrator the email they would get today. */
export function TestEmailButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [isSending, startSending] = useTransition();

  function send() {
    startSending(async () => {
      const result = await sendTestEmailAction();
      if (!result.ok)
        return void toast.error(result.error.fieldErrors?.root?.[0] ?? errorMessage(result.error));
      if (result.data.sent) toast.success(`Correo de prueba enviado a ${result.data.to}`);
      else toast.error(`El servidor de correo no lo aceptó: ${result.data.error}`);
      router.refresh();
    });
  }

  return (
    <Button type="button" variant="outline" disabled={disabled || isSending} onClick={send}>
      <SendIcon aria-hidden />
      {isSending ? "Enviando…" : "Enviarme una prueba"}
    </Button>
  );
}
