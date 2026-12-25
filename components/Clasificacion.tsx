import { Importe } from "@/components/Ui";
import type { DatosVivos } from "@/lib/ligaViva";

export default function Clasificacion({ datos }: { datos: DatosVivos }) {
  const propio = datos.miEquipo?.id;
  const lider = Math.max(0, ...datos.equipos.map((e) => e.puntos ?? 0));
  return (
    <ol className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/60">
      {datos.equipos.map((e, i) => (
        <li key={e.id} className={`flex items-center gap-3 px-4 py-3 ${e.id === propio ? "bg-neutral-800" : ""}`}>
          <span className="w-6 font-cifra text-xl font-semibold text-neutral-400">{e.posicion ?? i + 1}</span>
          <span className="min-w-0 flex-1 truncate font-medium">
            {e.nombre}
            {e.id === propio && <span className="ml-2 text-sm font-normal text-neutral-300">Tú</span>}
            {e.valor != null && <span className="block text-sm font-normal text-neutral-400">Equipo de <Importe n={e.valor} /></span>}
          </span>
          <span className="text-right">
            <span className="font-cifra text-xl font-semibold tabular-nums">{e.puntos ?? "—"}</span>
            <span className="block text-xs tabular-nums text-neutral-400">
              {e.puntos === null ? "" : e.puntos === lider ? "líder" : `a ${lider - e.puntos} del líder`}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
