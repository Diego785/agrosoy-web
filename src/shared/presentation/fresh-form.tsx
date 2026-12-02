"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * Wraps a create or edit page (D61). Next keeps the last pages visited alive, forms included, so
 * opening "Registrar compra" again showed the purchase just saved, and "Editar borrador" what was
 * typed on an earlier visit instead of what is saved. Opened from a link, the form now starts
 * afresh from what the server sends; the browser's back and forward buttons still restore it.
 */
export function FreshForm({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
