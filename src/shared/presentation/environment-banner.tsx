import { FlaskConicalIcon } from "lucide-react";
import { connection } from "next/server";

/**
 * Staging holds a copy of production's data (D14), so every page there says it is for testing.
 * ENVIRONMENT comes from the server's .env at run time, never from the build: the same image runs
 * both environments, hence `connection()` before reading it.
 */
export async function EnvironmentBanner() {
  await connection();
  if (process.env.ENVIRONMENT !== "staging") return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-400 px-4 py-1.5 text-center text-sm font-medium text-amber-950 print:hidden"
    >
      <FlaskConicalIcon className="size-4 shrink-0" aria-hidden />
      Sistema de pruebas: lo que registres aquí no es real.
    </div>
  );
}
