"use client";

import { useState, type ReactNode } from "react";
import { useLiga } from "@/lib/LigaProvider";
import { LIGA_API_URL, pedirActualizacion } from "@/lib/ligaViva";

/** La edad de los datos y, con clave, el botón para pedir otros nuevos a LaLiga. */
export default function Actualizar({ actualizado, children }: { actualizado: string; children: ReactNode }) {
  const { clave, ligaId, recargar } = useLiga();
  const [enCurso, setEnCurso] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);

  const pedir = async () => {
    if (!clave) return;
    setEnCurso(true);
    setAviso(null);
    try {
      const en = await pedirActualizacion(clave, ligaId ?? "");
      setAviso({ texto: en === actualizado ? "Ya estaban al día" : "Datos nuevos" });
      recargar();
      setTimeout(() => setAviso((a) => (a?.mal ? a : null)), 4000);
    } catch (e) {
      setAviso({ texto: `No se pudo actualizar: ${e instanceof Error ? e.message : "error desconocido"}`, mal: true });
    }
    setEnCurso(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-neutral-400">
      <span role="status" className={aviso?.mal ? "text-red-300" : undefined}>
        {enCurso ? "Pidiendo datos a LaLiga…" : (aviso?.texto ?? children)}
      </span>
      {clave && LIGA_API_URL && (
        <button
          type="button"
          disabled={enCurso}
          onClick={pedir}
          className="min-h-10 rounded-lg px-2 text-neutral-100 underline underline-offset-4 hover:bg-neutral-800 disabled:opacity-50"
        >
          Actualizar
        </button>
      )}
    </div>
  );
}
