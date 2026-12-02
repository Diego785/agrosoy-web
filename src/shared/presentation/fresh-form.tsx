"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * Wraps a create or edit page (D61, completing D31). `resetOnLeave` mounts a form again when its
 * screen is hidden, but with the data it had then, so "Editar borrador" could show what was saved
 * before the last edit. Opened from a link, or again after saving, the page now starts from what
 * the server sends; back and forward keep the same `bfcacheId` and are left to `resetOnLeave`.
 */
export function FreshForm({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
