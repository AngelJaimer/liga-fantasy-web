import { Importe, Jugador } from "@/components/Ui";
import { fechaHora } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { cuentaAtras, textoRestante } from "@/lib/robos";

/** Todas las cláusulas bloqueadas de la liga, de la que antes se abre a la que más tarda. */
export default function CuentaAtras({ datos }: { datos: DatosVivos }) {
  const { ahora } = useLiga();
  const bloqueados = cuentaAtras(datos, ahora);
  const duenos = new Map(datos.equipos.map((e) => [e.id, e.nombre]));
  const propio = datos.miEquipo?.id;
  return (
    <ul className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/60">
      {bloqueados.length === 0 && (
        <li className="p-4 text-sm text-neutral-400">No hay cláusulas bloqueadas.</li>
      )}
      {bloqueados.map(({ jugador: j, abre }) => (
        <li key={j.id} className="flex items-center justify-between gap-3 px-4 py-3">
          <Jugador nombre={j.nombre} posicion={j.posicion}>
            {j.equipoId === propio ? <span className="text-neutral-100">Tuyo</span> : (duenos.get(j.equipoId) ?? "—")} ·{" "}
            <Importe n={j.clausula} />
          </Jugador>
          <div className="shrink-0 text-right">
            <div className={`font-cifra text-xl font-semibold tabular-nums ${abre - ahora < 86_400_000 ? "text-amber-300" : ""}`}>
              {textoRestante(abre - ahora)}
            </div>
            <div className="text-xs text-neutral-400">{fechaHora(abre)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
