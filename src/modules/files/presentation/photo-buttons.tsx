"use client";

import { CameraIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/shared/presentation/action-result";
import { errorMessage } from "@/shared/presentation/error-messages";
import { Button } from "@/shared/presentation/ui/button";
import { reducePhoto } from "./reduce-photo";

const failure = (result: Extract<ActionResult<unknown>, { ok: false }>) =>
  result.error.fieldErrors?.root?.[0] ?? errorMessage(result.error);

/**
 * Takes or picks a photo, reduces it in the browser and uploads it (D67); with a photo, also
 * changes or removes it. The actions come bound to their document. `removeLabel` names the photo
 * where another "Quitar" sits beside it, as on an expense.
 */
export function PhotoButtons({
  hasPhoto,
  upload,
  remove,
  removeLabel = "Quitar",
}: {
  hasPhoto: boolean;
  upload: (data: FormData) => Promise<ActionResult<null>>;
  remove: () => Promise<ActionResult<null>>;
  removeLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [isWorking, startWork] = useTransition();
  const [working, setWorking] = useState<"upload" | "remove" | null>(null);

  function send(file: File) {
    setWorking("upload");
    startWork(async () => {
      let photo: Blob;
      try {
        photo = await reducePhoto(file);
      } catch {
        toast.error("No se pudo leer la foto. Prueba con otra o con una captura.");
        return;
      }
      const data = new FormData();
      data.append("photo", photo, "foto.jpg");
      const result = await upload(data);
      if (!result.ok) return void toast.error(failure(result));
      toast.success(hasPhoto ? "Foto cambiada" : "Foto guardada");
    });
  }

  function drop() {
    setWorking("remove");
    startWork(async () => {
      const result = await remove();
      if (!result.ok) return void toast.error(failure(result));
      toast.success("Foto quitada");
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so choosing the same photo again still sends it.
          event.target.value = "";
          if (file) send(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isWorking}
        onClick={() => input.current?.click()}
      >
        <CameraIcon aria-hidden />
        {isWorking && working === "upload" ? "Subiendo…" : hasPhoto ? "Cambiar foto" : "Subir foto"}
      </Button>
      {hasPhoto && (
        <Button type="button" variant="ghost" size="sm" disabled={isWorking} onClick={drop}>
          <Trash2Icon aria-hidden />
          {isWorking && working === "remove" ? "Quitando…" : removeLabel}
        </Button>
      )}
    </div>
  );
}
