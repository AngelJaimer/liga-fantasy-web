import { Barra, FILAS, Importe } from "@/components/Ui";
import type { DatosVivos } from "@/lib/ligaViva";

export default function Clasificacion({ datos }: { datos: DatosVivos }) {
  const propio = datos.miEquipo?.id;
  const puntos = datos.equipos.map((e) => e.puntos ?? 0);
  const lider = Math.max(0, ...puntos);
  // La barra es la distancia: con la escala desde cero, todos parecerían iguales.
  const base = Math.min(...puntos) - (lider - Math.min(...puntos)) * 0.15;
  return (
    <ol className={FILAS}>
      {datos.equipos.map((e, i) => (
        <li key={e.id} className={`flex gap-3 px-4 py-3 ${e.id === propio ? "bg-neutral-800/60" : ""}`}>
          <span className="w-5 shrink-0 font-cifra text-xl font-semibold leading-7 text-neutral-400">{e.posicion ?? i + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate font-medium">{e.nombre}</span>
              <span className="font-cifra text-2xl font-semibold leading-7 tabular-nums">{e.puntos ?? "—"}</span>
            </div>
            <div className="my-1.5">
              <Barra n={e.puntos === null || lider === base ? 0 : (e.puntos - base) / (lider - base)} className={e.id === propio ? "bg-neutral-50" : "bg-neutral-500"} />
            </div>
            <div className="flex justify-between gap-3 text-xs tabular-nums text-neutral-400">
              <span>{e.valor != null && <>Equipo: <Importe n={e.valor} /></>}</span>
              <span>{e.puntos === null ? "" : e.puntos === lider ? "Líder" : `a ${lider - e.puntos}`}</span>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
