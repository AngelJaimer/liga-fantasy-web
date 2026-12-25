import { useState } from "react";
import { BOTON_SUAVE } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { cargarAnalisis } from "@/lib/ligaViva";

/** Guarda en un archivo todo lo que usa la estimación, para poder repasarla con la liga de verdad. */
export default function DescargarAnalisis() {
  const { clave, ligaId } = useLiga();
  const [estado, setEstado] = useState<"descargando" | "mal" | null>(null);
  if (!clave) return null;
  const descargar = async () => {
    setEstado("descargando");
    try {
      const datos = await cargarAnalisis(clave, ligaId ?? "");
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(new Blob([JSON.stringify(datos)], { type: "application/json" }));
      enlace.download = "saldos-para-revisar.json";
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);
      setEstado(null);
    } catch {
      setEstado("mal");
    }
  };
  return (
    <div className="space-y-1">
      <button type="button" onClick={descargar} disabled={estado === "descargando"} className={`${BOTON_SUAVE} disabled:opacity-50`}>
        Descargar datos para revisar el modelo
      </button>
      <p className="text-neutral-400">
        {estado === "mal" ? "No se pudo descargar. Prueba en un rato." : "Movimientos, cláusulas y tu saldo; sin nombres de mánagers ni claves."}
      </p>
    </div>
  );
}
