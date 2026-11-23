"use client";

import { ArchiveIcon, ArchiveRestoreIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/shared/presentation/error-messages";
import { Button } from "@/shared/presentation/ui/button";
import type { Warehouse } from "../application/inventory-ports";
import { setWarehouseActiveAction } from "./warehouse-actions";
import { WAREHOUSES_PATH } from "./inventory-routes";

/** Deactivates a warehouse, or brings a deactivated one back. */
export function WarehouseStatusButton({ warehouse }: { warehouse: Warehouse }) {
  const router = useRouter();
  const [isWorking, startWorking] = useTransition();

  function change(active: boolean) {
    startWorking(async () => {
      const result = await setWarehouseActiveAction(warehouse.id, active);
      if (!result.ok)
        return void toast.error(result.error.fieldErrors?.root?.[0] ?? errorMessage(result.error));
      toast.success(active ? `${warehouse.name} reactivado` : `${warehouse.name} desactivado`);
      router.push(WAREHOUSES_PATH);
    });
  }

  return warehouse.isActive ? (
    <Button type="button" variant="outline" disabled={isWorking} onClick={() => change(false)}>
      <ArchiveIcon aria-hidden />
      Desactivar almacén
    </Button>
  ) : (
    <Button type="button" variant="outline" disabled={isWorking} onClick={() => change(true)}>
      <ArchiveRestoreIcon aria-hidden />
      Reactivar almacén
    </Button>
  );
}
