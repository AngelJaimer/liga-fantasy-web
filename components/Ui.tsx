"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ESTADOS, clubCorto, colorCambio, corto, eur, pct } from "@/lib/formato";

export const TARJETA = "rounded-2xl bg-neutral-900 p-4";
export const BOTON = "min-h-11 rounded-xl bg-neutral-100 px-4 text-sm font-semibold text-neutral-950 hover:bg-white disabled:opacity-50";
export const BOTON_SUAVE = "min-h-11 rounded-xl bg-neutral-800 px-4 text-sm text-neutral-100 hover:bg-neutral-700 disabled:opacity-50";
export const ENLACE = "py-1 text-neutral-100 underline underline-offset-4";
/** Una columna en el móvil y dos en pantallas anchas. */
export const REJILLA = "grid grid-cols-1 items-start gap-3 lg:grid-cols-2";
/** Lista de filas dentro de una sola tarjeta. */
export const FILAS = "divide-y divide-neutral-800 overflow-hidden rounded-2xl bg-neutral-900";

export const TRAZO = "fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.75]";

/** Solo para páginas sin pestañas: en las demás, el menú ya dice dónde estás. */
export const Titulo = ({ children }: { children: ReactNode }) => (
  <h1 className="pt-5 font-cifra text-3xl font-semibold">{children}</h1>
);

export function Aviso({ tono = "cuidado", children }: { tono?: "cuidado" | "error"; children: ReactNode }) {
  const color = tono === "error" ? "bg-red-400/10 text-red-200" : "bg-amber-300/10 text-amber-100";
  return <p className={`rounded-xl px-4 py-3 text-sm ${color}`}>{children}</p>;
}

/** Panel que sube desde abajo en el móvil y va centrado en pantallas anchas. Montarlo lo abre. */
export function Hoja({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      onClose={alCerrar}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-neutral-900 text-left text-base font-normal text-neutral-100 backdrop:bg-neutral-950/80 md:mb-auto md:rounded-3xl"
    >
      <div className="px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-cifra text-2xl font-semibold">{titulo}</h2>
          <button type="button" aria-label="Cerrar" onClick={() => ref.current?.close()} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-neutral-300 hover:bg-neutral-800">
            <svg viewBox="0 0 20 20" aria-hidden className={`size-5 ${TRAZO}`}><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** La letra pequeña, detrás de un «?»: a mano, pero sin ocupar la pantalla. */
export function Info({ titulo, children }: { titulo: string; children: ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Ayuda: ${titulo}`}
        onClick={() => setAbierta(true)}
        className="-m-1 grid size-11 shrink-0 place-items-center rounded-full text-neutral-400 hover:text-neutral-100"
      >
        <svg viewBox="0 0 24 24" aria-hidden className={`size-5 ${TRAZO}`}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.7M12 16.5v.01" />
        </svg>
      </button>
      {abierta && (
        <Hoja titulo={titulo} alCerrar={() => setAbierta(false)}>
          <div className="space-y-3 pt-1 text-sm leading-relaxed text-neutral-300">{children}</div>
        </Hoja>
      )}
    </>
  );
}

export function Cargando({ que }: { que: string }) {
  return (
    <div role="status" className={REJILLA}>
      <span className="sr-only">Cargando {que}…</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-36 rounded-2xl bg-neutral-900 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

type Opciones<T extends string> = {
  opciones: readonly (readonly [T, string, number?])[];
  valor: T;
  onCambio: (id: T) => void;
  etiqueta: string;
};

/** Las vistas de una página: siempre a la vista, justo bajo la cabecera. */
export function Pestanas<T extends string>({ opciones, valor, onCambio, etiqueta }: Opciones<T>) {
  return (
    <div role="group" aria-label={etiqueta} className="sticky top-14 z-10 -mx-4 flex border-b border-neutral-800 bg-neutral-950/95 px-4 backdrop-blur">
      {opciones.map(([id, nombre]) => (
        <button
          key={id}
          type="button"
          aria-pressed={valor === id}
          onClick={() => {
            onCambio(id);
            window.scrollTo(0, 0);
          }}
          className="-mb-px min-h-12 grow whitespace-nowrap border-b-2 border-transparent px-1 text-sm text-neutral-400 min-[360px]:px-2 min-[360px]:text-[15px] hover:text-neutral-100 aria-pressed:border-neutral-100 aria-pressed:font-semibold aria-pressed:text-neutral-50 sm:grow-0 sm:px-5"
        >
          {nombre}
        </button>
      ))}
    </div>
  );
}

const CHIP = "min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm bg-neutral-900 text-neutral-300 hover:text-neutral-50 aria-pressed:bg-neutral-100 aria-pressed:font-medium aria-pressed:text-neutral-950";

/** Para acotar lo que se ve dentro de una pestaña: elegir uno. */
export function Segmentos<T extends string>({ opciones, valor, onCambio, etiqueta }: Opciones<T>) {
  return (
    <div role="group" aria-label={etiqueta} className="-ml-4 flex min-w-0 gap-2 overflow-x-auto py-1 pl-4 [scrollbar-width:none]">
      {opciones.map(([id, nombre, n]) => (
        <button key={id} type="button" aria-pressed={valor === id} onClick={() => onCambio(id)} className={CHIP}>
          {nombre}
          {n !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** Cambia cómo se calcula lo que se ve, sin quitar nada: elegir uno. */
export function Selector<T extends string>({ opciones, valor, onCambio, etiqueta }: Opciones<T>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      <span className="text-neutral-400">{etiqueta}</span>
      <div role="group" aria-label={etiqueta} className="flex shrink-0 rounded-full bg-neutral-900 p-1">
        {opciones.map(([id, nombre]) => (
          <button
            key={id}
            type="button"
            aria-pressed={valor === id}
            onClick={() => onCambio(id)}
            className="min-h-9 whitespace-nowrap rounded-full px-3 text-neutral-300 hover:text-neutral-50 aria-pressed:bg-neutral-700 aria-pressed:font-medium aria-pressed:text-neutral-50"
          >
            {nombre}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Se enciende y se apaga solo. */
export const Filtro = ({ activo, onCambio, children }: { activo: boolean; onCambio: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={activo} onClick={onCambio} className={CHIP}>{children}</button>
);

const TONOS = {
  neutro: "bg-neutral-800 text-neutral-200",
  bien: "bg-emerald-400/15 text-emerald-300",
  fuerte: "bg-emerald-400 text-neutral-950",
  cuidado: "bg-amber-300/15 text-amber-200",
  mal: "bg-red-400/15 text-red-300",
};
export type Tono = keyof typeof TONOS;
export const Etiqueta = ({ tono = "neutro", children }: { tono?: Tono; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-md px-1.5 text-xs font-semibold leading-5 ${TONOS[tono]}`}>{children}</span>
);

export const Flecha = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 20 20" aria-hidden className={`size-5 shrink-0 text-neutral-400 ${TRAZO} ${className}`}><path d="m5 8 5 5 5-5" /></svg>
);

/** Una fila que se abre al pulsarla: lo importante cerrado y el porqué dentro. */
export function Desplegable({ resumen, children }: { resumen: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 list-none items-center gap-3 px-4 py-3 hover:bg-neutral-800/50 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">{resumen}</div>
        <Flecha className="group-open:rotate-180" />
      </summary>
      <div className="space-y-4 px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

/** De 0 a 1. */
export const Barra = ({ n, className = "bg-neutral-300" }: { n: number; className?: string }) => (
  <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
    <div className={`h-full rounded-full ${className}`} style={{ width: `${Math.min(1, Math.max(0, n)) * 100}%` }} />
  </div>
);

/** Las primeras de una lista, y el botón para ver el resto. */
export function useVerMas(n: number): [number, (total: number) => ReactNode] {
  const [todas, setTodas] = useState(false);
  return [
    todas ? Infinity : n,
    (total) =>
      !todas && total > n && (
        <button type="button" onClick={() => setTodas(true)} className="min-h-11 w-full text-sm text-neutral-300 hover:text-neutral-50">
          Ver {total - n} más
        </button>
      ),
  ];
}

const SIGLAS: Record<string, string> = { Portero: "POR", Defensa: "DEF", Centrocampista: "CEN", Delantero: "DEL" };

export const colorTitular = (p: number) => (p >= 0.7 ? "text-emerald-400" : p < 0.4 ? "text-red-400" : "text-neutral-100");

/** Por qué no se puede estimar: `tieneHistorico` es si se conoce cómo se ha movido su valor. */
export const motivoSinDato = (tieneHistorico: boolean) => (tieneHistorico ? "sin casos parecidos" : "aún sin histórico");

/** Posición, nombre y, debajo, club y lo que haga falta. */
export function Jugador({
  nombre, club, posicion, estado, junto, children,
}: {
  nombre: string; club?: string | null; posicion: string | null; estado?: string | null; /** Al lado del nombre. */ junto?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        title={posicion ?? undefined}
        className="grid size-10 shrink-0 place-items-center rounded-xl bg-neutral-800 font-cifra text-sm font-semibold tracking-wide text-neutral-200"
      >
        {SIGLAS[posicion ?? ""] ?? "ENT"}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{nombre}</span>
          {junto}
        </div>
        <div className="truncate text-sm text-neutral-400">
          {estado && estado !== "ok" && <span className="text-amber-300">{ESTADOS[estado] ?? estado} · </span>}
          {club && clubCorto(club)}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Importe en millones; el exacto sale al pasar por encima. */
export const Importe = ({ n, signo }: { n: number | null; signo?: boolean }) => (
  <span title={eur(n)} className="whitespace-nowrap tabular-nums">{signo && n !== null && n > 0 && "+"}{corto(n)}</span>
);

export const Cambio = ({ n, decimales = 1 }: { n: number | null; decimales?: number }) => (
  <span className={`whitespace-nowrap text-sm tabular-nums ${colorCambio(n)}`}>{pct(n, decimales)}</span>
);
