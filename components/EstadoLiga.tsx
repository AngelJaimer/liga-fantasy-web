"use client";

import { useState, type FormEvent } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import SelectorLiga from "@/components/SelectorLiga";
import { LIGA_API_URL } from "@/lib/ligaViva";
import type { useLiga } from "@/lib/useLiga";

const DATOS_VIEJOS_MS = 2 * 3_600_000;

function PedirClave({ error, onClave }: { error: string | null; onClave: (c: string) => void }) {
  const [valor, setValor] = useState("");
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (valor.trim()) onClave(valor.trim());
  };
  return (
    <form
      onSubmit={enviar}
      className="max-w-sm space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/40 p-4"
    >
      <Campo titulo="Clave de lectura (distinta de la contraseña de la web)">
        <input
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          autoComplete="off"
          className={CONTROL}
        />
      </Campo>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
        Ver datos
      </button>
    </form>
  );
}

/** Lo que falta para ver los datos: conexión, clave, errores o datos viejos. */
export default function EstadoLiga({ liga }: { liga: ReturnType<typeof useLiga> }) {
  const { clave, datos, error, ahora, guardarClave } = liga;
  if (!LIGA_API_URL) {
    return (
      <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-4 text-amber-200 text-sm">
        Falta conectar esta página con LaLiga Fantasy.
      </p>
    );
  }
  if (!clave) return <PedirClave error={error} onClave={guardarClave} />;
  return (
    <>
      <SelectorLiga ligas={liga.ligas} ligaId={liga.ligaId} onElegir={liga.elegirLiga} />
      {error && (
        <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-300 text-sm">
          No se pudieron leer los datos: {error}
        </p>
      )}
      {datos && ahora - Date.parse(datos.actualizadoEn) > DATOS_VIEJOS_MS && (
        <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-3 text-amber-200 text-sm">
          Estos datos llevan más de 2 horas sin actualizarse.{datos.aviso && ` ${datos.aviso}`}
        </p>
      )}
      {!datos && !error && <p className="text-neutral-500 text-sm">Cargando la liga…</p>}
    </>
  );
}
