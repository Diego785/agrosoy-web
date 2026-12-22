import type { UseFormRegisterReturn } from "react-hook-form";

/** Lets someone who isn't a technician have customers and sales of their own (D72). */
export function SellsField({ registration }: { registration: UseFormRegisterReturn }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" {...registration} />
      <span>
        También vende
        <span className="block text-xs text-muted-foreground">
          Se puede elegir como técnico en clientes, boletas y retiros, y sale en los reportes. Conserva los
          permisos de su rol.
        </span>
      </span>
    </label>
  );
}
