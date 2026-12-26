"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Actualizar from "@/components/Actualizar";
import { useLiga } from "@/lib/LigaProvider";

const PAGINAS: { href: string; nombre: string; corto: string; beta?: boolean; icono: ReactNode }[] = [
  {
    href: "/", nombre: "Mi liga", corto: "Mi liga",
    icono: <path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H5v1a3 3 0 0 0 3 3m8-4h3v1a3 3 0 0 1-3 3m-4 3v4m-4 3h8" />,
  },
  {
    href: "/mercado", nombre: "Mercado", corto: "Mercado",
    icono: <path d="M7 4v15m0 0-3-3m3 3 3-3m7 4V5m0 0-3 3m3-3 3 3" />,
  },
  {
    href: "/inteligencia", nombre: "Liga Intelligence", corto: "Intelligence", beta: true,
    icono: <path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" />,
  },
];

const ICONO_CUENTA = <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8a7.5 7.5 0 0 1 15 0" />;

const Beta = () => <span className="ml-0.5 text-[11px] text-amber-300">*beta</span>;

/** La liga que se mira en toda la web. Con una sola, es solo su nombre. */
function SelectorLiga() {
  const { ligas, ligaId, elegirLiga, datos } = useLiga();
  if (ligas.length < 2) {
    const nombre = datos?.liga ?? ligas[0]?.nombre;
    return nombre ? <span className="ml-1 truncate border-l border-neutral-700 pl-3 text-sm text-neutral-300">{nombre}</span> : null;
  }
  return (
    <div className="relative ml-1 min-w-0 pl-1 before:absolute before:left-0 before:top-1/2 before:h-4 before:w-px before:-translate-y-1/2 before:bg-neutral-700">
      <select
        aria-label="Liga"
        value={ligaId ?? ""}
        onChange={(e) => elegirLiga(e.target.value)}
        className="h-11 w-full max-w-56 appearance-none truncate rounded-lg bg-transparent pl-2 pr-7 text-sm font-medium text-neutral-100 hover:bg-neutral-900"
      >
        {ligas.map((l, i) => (
          <option key={l.id} value={i === 0 ? "" : l.id}>
            {l.nombre}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute right-2 top-3.5 size-4 fill-none stroke-neutral-300 stroke-2">
        <path d="m5 8 5 5 5-5" />
      </svg>
    </div>
  );
}

export function Cabecera() {
  const ruta = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-neutral-800 bg-neutral-950/95 backdrop-blur">
      <div className="relative mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
        <Link href="/" className="shrink-0 font-cifra text-xl font-semibold tracking-wide">
          Liga Fantasy
        </Link>
        <SelectorLiga />
        <div className="ml-auto md:order-last md:ml-0"><Actualizar /></div>
        <nav aria-label="Páginas" className="ml-auto hidden h-full md:flex">
          {PAGINAS.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={ruta === p.href ? "page" : undefined}
              className="flex items-center border-b-2 border-transparent px-3 text-sm text-neutral-400 hover:text-neutral-100 aria-[current]:border-neutral-100 aria-[current]:text-neutral-100"
            >
              {p.nombre}
              {p.beta && <Beta />}
            </Link>
          ))}
        </nav>
        <Link
          href="/cuenta"
          aria-label="Cuenta"
          title="Cuenta"
          aria-current={ruta === "/cuenta" ? "page" : undefined}
          className="hidden size-10 shrink-0 place-items-center rounded-lg text-neutral-400 hover:text-neutral-100 aria-[current]:bg-neutral-800 aria-[current]:text-neutral-50 md:grid"
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current [stroke-linecap:round] [stroke-width:1.75]">
            {ICONO_CUENTA}
          </svg>
        </Link>
      </div>
    </header>
  );
}

/** En el móvil, el menú va abajo, al alcance del pulgar. */
export function BarraInferior() {
  const ruta = usePathname();
  return (
    <nav
      aria-label="Páginas"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-neutral-800 bg-neutral-950 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {[...PAGINAS, { href: "/cuenta", corto: "Cuenta", icono: ICONO_CUENTA }].map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={ruta === p.href ? "page" : undefined}
          className="flex h-16 flex-col items-center justify-center gap-1 text-xs text-neutral-400 aria-[current]:font-medium aria-[current]:text-neutral-50"
        >
          <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.75]">
            {p.icono}
          </svg>
          {p.corto}
        </Link>
      ))}
    </nav>
  );
}
