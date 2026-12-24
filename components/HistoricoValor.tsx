import type { ReactNode } from "react";
import Dato from "@/components/Dato";
import GraficoValor, { fechaDe } from "@/components/GraficoValor";
import { colorCambio, eur } from "@/lib/formato";
import type { Tendencia } from "@/lib/robos";

const DIAS_TABLA = 10;

/** Gráfico de 30 días, extremos de la temporada y cambios diarios. */
export default function HistoricoValor({
  t,
  clausula,
  children,
}: {
  t: Tendencia | null;
  clausula?: number;
  children?: ReactNode;
}) {
  if (!t) return <p className="text-sm text-neutral-400">Sin histórico de valor.</p>;
  const cambios = t.valores
    .map((v, i) => ({ v, i, dif: i ? v - t.valores[i - 1] : 0 }))
    .slice(1)
    .reverse()
    .slice(0, DIAS_TABLA);
  return (
    <div className="grid gap-4 sm:grid-cols-2 pt-3 border-t border-neutral-800">
      <div className="space-y-2">
        <GraficoValor t={t} clausula={clausula} />
        <div className="grid grid-cols-2 gap-3 text-sm">
          <Dato titulo="Máx. temporada">{eur(t.max[0])}</Dato>
          <Dato titulo="Mín. temporada">{eur(t.min[0])}</Dato>
          {children}
        </div>
      </div>
      <table className="w-full text-xs tabular-nums self-start">
        <thead className="text-neutral-400">
          <tr>
            <th scope="col" className="text-left font-normal py-1">Fecha</th>
            <th scope="col" className="text-right font-normal">Cambio</th>
            <th scope="col" className="text-right font-normal">Valor</th>
          </tr>
        </thead>
        <tbody>
          {cambios.map((c) => (
            <tr key={c.i} className="border-t border-neutral-800/60">
              <td className="py-1">{fechaDe(t, c.i)}</td>
              <td className={`text-right ${colorCambio(c.dif)}`}>
                {c.dif > 0 ? "+" : ""}
                {c.dif.toLocaleString("es-ES")}
              </td>
              <td className="text-right">{c.v.toLocaleString("es-ES")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
