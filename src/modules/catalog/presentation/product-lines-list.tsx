import { requireActor } from "@/modules/identity/presentation/current-user";
import { getDb } from "@/shared/infrastructure/db/client";
import { Loading, Skeleton } from "@/shared/presentation/skeletons";
import { listProductLines } from "../application/product-line-use-cases";
import { catalogDeps } from "./catalog-deps";
import { CreateProductLineForm, ProductLineRow } from "./product-line-controls";

export async function ProductLinesList() {
  const actor = await requireActor();
  const lines = await listProductLines(catalogDeps(getDb()), actor);
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <ul aria-label="Líneas" className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
        {lines.map((line) => (
          <li key={line.id} className="px-4 py-3 text-sm">
            <ProductLineRow line={line} />
          </li>
        ))}
      </ul>
      <section className="rounded-xl border bg-card p-5 shadow-xs">
        <CreateProductLineForm />
      </section>
    </div>
  );
}

/** The lines while they load: rows like `ProductLineRow`, then the new line form. */
export function ProductLinesListSkeleton() {
  return (
    <Loading label="Cargando líneas" className="max-w-xl gap-6">
      <ul aria-hidden className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
        {[0, 1].map((row) => (
          <li key={row} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="flex flex-col gap-1.5 py-0.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
            <div className="flex gap-1">
              <Skeleton className="h-7 w-20 rounded-lg" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          </li>
        ))}
      </ul>
      <div aria-hidden className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
        <Skeleton className="my-0.5 h-4 w-24" />
        <div className="flex gap-2">
          <Skeleton className="h-9 flex-1 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
        <Skeleton className="h-9 w-64 rounded-lg" />
      </div>
    </Loading>
  );
}
