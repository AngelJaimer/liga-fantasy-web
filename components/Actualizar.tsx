"use client";

import { useState } from "react";
import { useLiga } from "@/lib/LigaProvider";
import { LIGA_API_URL, pedirActualizacion } from "@/lib/ligaViva";
import { hace } from "@/lib/formato";

/** La edad de los datos y, al pulsar, otros nuevos de LaLiga. Vive en la cabecera: vale para todas las páginas. */
export default function Actualizar() {
  const { clave, ligaId, datos, ahora, recargar } = useLiga();
  const [enCurso, setEnCurso] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  if (!clave || !LIGA_API_URL || !datos || !ahora) return null;
  const edad = hace(Math.max(0, ahora - Date.parse(datos.actualizadoEn)));

  const pedir = async () => {
    setEnCurso(true);
    setAviso(null);
    try {
      const en = await pedirActualizacion(clave, ligaId ?? "");
      setAviso({ texto: en === datos.actualizadoEn ? "Ya estaban al día" : "Datos nuevos" });
      recargar();
    } catch (e) {
      setAviso({ texto: `No se pudo actualizar: ${e instanceof Error ? e.message : "error desconocido"}`, mal: true });
    }
    setTimeout(() => setAviso(null), 6000);
    setEnCurso(false);
  };

  return (
    <>
      <button
        type="button"
        disabled={enCurso}
        onClick={pedir}
        aria-label={`Actualizar. Datos de ${edad}`}
        title={`Datos de ${edad}`}
        className="flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs text-neutral-400 hover:text-neutral-100"
      >
        <svg viewBox="0 0 24 24" aria-hidden className={`size-5 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.75] ${enCurso ? "motion-safe:animate-spin" : ""}`}>
          <path d="M20 11a8 8 0 0 0-14.3-4L4 9m0-5v5h5M4 13a8 8 0 0 0 14.3 4l1.7-2m0 5v-5h-5" />
        </svg>
        {edad.replace(/^hace /, "").replace("ahora mismo", "ahora")}
      </button>
      <div role="status" className="absolute inset-x-0 top-full flex justify-center px-4">
        {(enCurso || aviso) && (
          <p className={`mt-2 rounded-xl px-4 py-2 text-sm shadow-lg ${aviso?.mal ? "bg-red-300 text-neutral-950" : "bg-neutral-100 text-neutral-950"}`}>
            {aviso?.texto ?? "Pidiendo datos a LaLiga…"}
          </p>
        )}
      </div>
    </>
  );
}
