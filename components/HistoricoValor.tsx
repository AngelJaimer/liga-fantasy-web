import type { ReactNode } from "react";
import Dato from "@/components/Dato";
import GraficoValor, { fechaDe } from "@/components/GraficoValor";
import { Importe } from "@/components/Ui";
import { colorCambio, eur } from "@/lib/formato";
import type { Proyeccion, Tendencia } from "@/lib/robos";

const DIAS_TABLA = 10;

/** Lo que se espera, el gráfico de 30 días y, si se pide, el cambio de cada día. */
export default function HistoricoValor({
  t, clausula, proyeccion = null, children,
}: {
  t: Tendencia | null;
  clausula?: number;
  proyeccion?: Proyeccion | null;
  /** Datos exactos de cada pestaña. */
  children?: ReactNode;
}) {
  const cambios = (t?.valores ?? [])
    .map((v, i, todos) => ({ v, i, dif: i ? v - todos[i - 1] : 0 }))
    .slice(1)
    .reverse()
    .slice(0, DIAS_TABLA);
  return (
    <div className="space-y-4 border-t border-neutral-800 pt-3 text-sm">
      {proyeccion && (
        <div className="grid grid-cols-3 gap-3">
          {([7, 14, 30] as const).map((d) => (
            <Dato key={d} titulo={`Valor en ${d} días`}><Importe n={proyeccion[d]} /></Dato>
          ))}
        </div>
      )}
      {children && <div className="grid grid-cols-2 gap-3">{children}</div>}
      {t ? (
        <>
          <GraficoValor t={t} clausula={clausula} />
          <details>
            <summary className="w-fit py-2 text-neutral-300">Día a día</summary>
            <div className="grid grid-cols-2 gap-3 pb-3">
              <Dato titulo="Máx. temporada">{eur(t.max[0])}</Dato>
              <Dato titulo="Mín. temporada">{eur(t.min[0])}</Dato>
            </div>
            <table className="w-full text-xs tabular-nums">
              <thead className="text-neutral-400">
                <tr>
                  <th scope="col" className="py-1 text-left font-normal">Fecha</th>
                  <th scope="col" className="text-right font-normal">Cambio</th>
                  <th scope="col" className="text-right font-normal">Valor</th>
                </tr>
              </thead>
              <tbody>
                {cambios.map((c) => (
                  <tr key={c.i} className="border-t border-neutral-800">
                    <td className="py-1">{fechaDe(t, c.i)}</td>
                    <td className={`text-right ${colorCambio(c.dif)}`}>{c.dif > 0 ? "+" : ""}{c.dif.toLocaleString("es-ES")}</td>
                    <td className="text-right">{c.v.toLocaleString("es-ES")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <p className="text-neutral-400">Sin histórico de valor.</p>
      )}
    </div>
  );
}
