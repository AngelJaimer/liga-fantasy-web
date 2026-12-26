import Link from "next/link";
import type { ReactNode } from "react";

/** Algo que solo funciona con la cuenta conectada: se ve, pero apagado y diciendo qué da. */
export default function Bloqueado({ titulo, enlace = true, children }: { titulo: string; enlace?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-dashed border-neutral-700 p-4 text-sm text-neutral-400">
      <h3 className="flex items-center gap-2 font-medium">
        <svg viewBox="0 0 20 20" aria-hidden className="size-4 shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-width:1.75]">
          <path d="M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9" />
        </svg>
        {titulo}
        <span className="sr-only"> (necesita tu cuenta conectada)</span>
      </h3>
      <p className="mt-1 max-w-prose">{children}</p>
      {enlace && (
        <Link href="/cuenta" className="mt-1 inline-block py-1 text-neutral-100 underline underline-offset-4">
          Cómo desbloquearlo
        </Link>
      )}
    </section>
  );
}
