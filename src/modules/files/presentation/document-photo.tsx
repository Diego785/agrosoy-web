import Image from "next/image";
import type { ReactNode } from "react";
import { formatDateTime } from "@/shared/presentation/format";
import type { StoredFileInfo } from "../application/file-ports";

/**
 * A document's photo with who uploaded it and when, opening full size in a new tab; or what to do
 * without one. `src` changes with each photo, so a new one shows at once.
 */
export function DocumentPhoto({
  id,
  title,
  photo,
  src,
  empty,
  actions,
}: {
  id: string;
  title: string;
  photo: StoredFileInfo | null;
  src: string;
  empty: string;
  actions?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
        <h3 id={id} className="text-sm font-semibold">
          {title}
        </h3>
        {actions && <div className="print:hidden">{actions}</div>}
      </div>
      {photo ? (
        <figure className="flex flex-col gap-2 p-5">
          <a
            href={src}
            target="_blank"
            rel="noopener"
            className="relative block h-80 overflow-hidden rounded-lg border bg-muted sm:h-96"
          >
            {/* Not optimized: the photo is behind the session, and it is already reduced (D67). */}
            <Image
              src={src}
              alt={title}
              fill
              unoptimized
              sizes="(min-width: 64rem) 56rem, 100vw"
              className="object-contain"
            />
          </a>
          <figcaption className="text-xs text-muted-foreground">
            Subida el {formatDateTime(photo.uploadedAt)}
            {photo.uploadedByName && ` por ${photo.uploadedByName}`}. Tócala para verla en grande.
          </figcaption>
        </figure>
      ) : (
        <p className="px-5 py-4 text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
