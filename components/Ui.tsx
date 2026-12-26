import type { ReactNode } from "react";
import Actualizar from "@/components/Actualizar";
import { colorCambio, corto, eur, hace, pct } from "@/lib/formato";
import { ESTADOS } from "@/lib/formato";
import type { Proyeccion } from "@/lib/robos";

export const TARJETA = "rounded-xl border border-neutral-800 bg-neutral-900/60 p-4";
export const BOTON = "rounded-lg bg-neutral-100 px-4 py-2.5 text-sm font-semibold text-neutral-950 hover:bg-white";
export const BOTON_SUAVE = "rounded-lg bg-neutral-800 px-3 py-2 text-sm text-neutral-100 hover:bg-neutral-700";
/** Una columna en el móvil y dos en pantallas anchas. */
export const REJILLA = "grid items-start gap-3 lg:grid-cols-2";

export function Titulo({
  children, beta, actualizado, ahora,
}: {
  children: ReactNode; beta?: boolean; actualizado?: string; ahora: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h1 className="font-cifra text-3xl font-semibold">
        {children}
        {beta && <span className="ml-1 font-sans text-sm font-normal text-amber-300">*beta</span>}
      </h1>
      {actualizado && ahora > 0 && (
        <Actualizar actualizado={actualizado}>Datos de {hace(Math.max(0, ahora - Date.parse(actualizado)))}</Actualizar>
      )}
    </div>
  );
}

export function Aviso({ tono = "cuidado", children }: { tono?: "cuidado" | "error"; children: ReactNode }) {
  const color = tono === "error" ? "border-red-400/40 bg-red-400/10 text-red-200" : "border-amber-300/40 bg-amber-300/10 text-amber-100";
  return <p className={`rounded-lg border p-3 text-sm ${color}`}>{children}</p>;
}

/** La letra pequeña, a mano pero sin ocupar la pantalla. */
export function Explicacion({ titulo = "Cómo se calcula", children }: { titulo?: string; children: ReactNode }) {
  return (
    <details className="text-sm text-neutral-400">
      <summary className="w-fit py-1 hover:text-neutral-100">{titulo}</summary>
      <div className="max-w-prose space-y-2 pb-2 pt-1 leading-relaxed">{children}</div>
    </details>
  );
}

export function Cargando({ que }: { que: string }) {
  return (
    <div role="status" className={REJILLA}>
      <span className="sr-only">Cargando {que}…</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-36 rounded-xl bg-neutral-900 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

export function Segmentos<T extends string>({
  opciones, valor, onCambio, etiqueta,
}: {
  opciones: readonly (readonly [T, string, number?])[];
  valor: T;
  onCambio: (id: T) => void;
  etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex w-full gap-1 rounded-xl bg-neutral-900 p-1 sm:w-fit">
      {opciones.map(([id, nombre, n]) => (
        <button
          key={id}
          type="button"
          aria-pressed={valor === id}
          onClick={() => onCambio(id)}
          className="min-h-10 grow whitespace-nowrap rounded-lg px-2 text-sm text-neutral-300 hover:text-neutral-50 aria-pressed:bg-neutral-100 aria-pressed:font-medium aria-pressed:text-neutral-950 sm:px-4"
        >
          {nombre}
          {n !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{n}</span>}
        </button>
      ))}
    </div>
  );
}

const SIGLAS: Record<string, string> = { Portero: "POR", Defensa: "DEF", Centrocampista: "CEN", Delantero: "DEL" };

/** Posición, nombre y, debajo, club y lo que haga falta. */
export const colorTitular = (p: number) => (p >= 0.7 ? "text-emerald-400" : p < 0.4 ? "text-red-400" : "text-neutral-100");

/** Por qué no se puede estimar: `tieneHistorico` es si se conoce cómo se ha movido su valor. */
export const motivoSinDato = (tieneHistorico: boolean) => (tieneHistorico ? "sin casos parecidos" : "aún sin histórico");

export function Jugador({
  nombre, club, posicion, estado, titular, children,
}: {
  nombre: string; club?: string | null; posicion: string | null; estado?: string | null; children?: ReactNode;
  /** Probabilidad (0-1) de ser titular; null si no se sabe, y sin poner si no se quiere enseñar. */
  titular?: number | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        title={posicion ?? undefined}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-neutral-800 font-cifra text-sm font-semibold tracking-wide text-neutral-200"
      >
        {SIGLAS[posicion ?? ""] ?? "—"}
      </span>
      <div className="min-w-0">
        <div className="truncate font-medium">{nombre}</div>
        <div className="text-sm text-neutral-400">
          {club !== undefined && (club ?? "—")}
          {children}
          {estado && estado !== "ok" && <span className="text-amber-300"> · {ESTADOS[estado] ?? estado}</span>}
        </div>
        {titular !== undefined && (
          <div className="text-sm text-neutral-400">
            Titular: {titular === null ? "sin dato" : <span className={`font-medium tabular-nums ${colorTitular(titular)}`}>{Math.round(titular * 100)}%</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Importe en millones; el exacto sale al pasar por encima. */
export const Importe = ({ n }: { n: number | null }) => (
  <span title={eur(n)} className="whitespace-nowrap tabular-nums">{corto(n)}</span>
);

export const Cambio = ({ n, decimales = 1 }: { n: number | null; decimales?: number }) => (
  <span className={`whitespace-nowrap text-sm tabular-nums ${colorCambio(n)}`}>{pct(n, decimales)}</span>
);

/** Proyección a 14 días, con la de 7 y 30 debajo. */
export function ValorFuturo({ p }: { p: Proyeccion | null }) {
  return (
    <>
      <Importe n={p?.[14] ?? null} />
      {p && (
        <span className="block text-xs leading-5 text-neutral-400">
          7 d <Importe n={p[7]} />
          <br />
          30 d <Importe n={p[30]} />
        </span>
      )}
    </>
  );
}
