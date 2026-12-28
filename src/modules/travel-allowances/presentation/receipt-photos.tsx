import { ReceiptIcon } from "lucide-react";
import Image from "next/image";
import { PhotoButtons } from "@/modules/files/presentation/photo-buttons";
import type { ActionResult } from "@/shared/presentation/action-result";
import type { ReceiptSide } from "../domain/expense-report";

/** The invoice's photos, front over back, each opening full size; an empty frame when it has none. */
export function ReceiptThumbnails({ front, back }: { front: string | null; back: string | null }) {
  if (!front) {
    return (
      <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground">
        <ReceiptIcon className="size-5" aria-label="Sin foto" />
      </span>
    );
  }
  return (
    <div className="flex shrink-0 flex-col gap-2">
      <Thumbnail href={front} alt="Factura" />
      {back && <Thumbnail href={back} alt="Reverso de la factura" />}
    </div>
  );
}

function Thumbnail({ href, alt }: { href: string; alt: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="relative size-16 overflow-hidden rounded-md border bg-muted"
    >
      {/* Not optimized: the photo is behind the session, and it is already reduced (D67). */}
      <Image src={href} alt={alt} fill unoptimized sizes="4rem" className="object-cover" />
    </a>
  );
}

/**
 * The buttons for the invoice's front and, once it is there, its optional back. With both, only the
 * back can be removed: the front would take it along, and a phone has little room for more buttons.
 */
export function ReceiptPhotoButtons({
  hasFront,
  hasBack,
  upload,
  remove,
}: {
  hasFront: boolean;
  hasBack: boolean;
  upload: Record<ReceiptSide, (data: FormData) => Promise<ActionResult<null>>>;
  remove: Record<ReceiptSide, () => Promise<ActionResult<null>>>;
}) {
  return (
    <>
      <PhotoButtons
        hasPhoto={hasFront}
        upload={upload.front}
        remove={hasBack ? undefined : remove.front}
        removeLabel="Quitar foto"
      />
      {hasFront && (
        <PhotoButtons
          hasPhoto={hasBack}
          upload={upload.back}
          remove={remove.back}
          uploadLabel="Agregar reverso"
          changeLabel="Cambiar reverso"
          removeLabel="Quitar reverso"
        />
      )}
    </>
  );
}
