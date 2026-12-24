"use client";

import { useState } from "react";
import type { Tendencia } from "@/lib/robos";

const ANCHO = 320;
const ALTO = 150;
const M = { arriba: 12, derecha: 8, abajo: 20, izquierda: 44 };

const millones = (n: number) =>
  `${(n / 1e6).toLocaleString("es-ES", { maximumFractionDigits: n < 10e6 ? 2 : 1 })}M`;

export function fechaDe(t: Tendencia, i: number): string {
  const d = new Date(`${t.hasta}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (t.valores.length - 1 - i));
  return d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

/** Valor de los últimos 30 días, con la cláusula (si la hay) como línea de referencia. */
export default function GraficoValor({ t, clausula }: { t: Tendencia; clausula?: number }) {
  const [activo, setActivo] = useState<number | null>(null);
  const v = t.valores;
  if (v.length < 2) return null;

  const minV = Math.min(...v);
  const maxV = Math.max(...v);
  // La cláusula solo entra en la escala si no aplasta la línea del valor.
  const conClausula = clausula !== undefined && clausula <= maxV * 1.5 && clausula >= minV / 1.5;
  const lo0 = conClausula ? Math.min(minV, clausula) : minV;
  const hi0 = conClausula ? Math.max(maxV, clausula) : maxV;
  const aire = (hi0 - lo0 || hi0 * 0.1) * 0.08;
  const lo = lo0 - aire;
  const hi = hi0 + aire;

  const x = (i: number) => M.izquierda + (i / (v.length - 1)) * (ANCHO - M.izquierda - M.derecha);
  const y = (n: number) => M.arriba + (1 - (n - lo) / (hi - lo)) * (ALTO - M.arriba - M.abajo);
  const linea = v.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join("");
  const marcas = [lo0, (lo0 + hi0) / 2, hi0];
  const i = activo ?? v.length - 1;

  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const caja = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - caja.left) / caja.width) * ANCHO;
    const frac = (px - M.izquierda) / (ANCHO - M.izquierda - M.derecha);
    setActivo(Math.min(v.length - 1, Math.max(0, Math.round(frac * (v.length - 1)))));
  };

  return (
    <figure>
      <figcaption className="text-xs text-neutral-400 mb-1">
        Valor el {fechaDe(t, i)}: <span className="text-neutral-100">{millones(v[i])}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={`Valor de los últimos ${v.length} días: de ${millones(v[0])} a ${millones(v[v.length - 1])}`}
        onPointerMove={mover}
        onPointerDown={mover}
        onPointerLeave={() => setActivo(null)}
      >
        {marcas.map((n) => (
          <g key={n}>
            <line x1={M.izquierda} x2={ANCHO - M.derecha} y1={y(n)} y2={y(n)} className="stroke-neutral-800" />
            <text x={M.izquierda - 5} y={y(n) + 3} textAnchor="end" className="fill-neutral-500 text-[9px]">
              {millones(n)}
            </text>
          </g>
        ))}
        {conClausula && (
          <g>
            <line
              x1={M.izquierda}
              x2={ANCHO - M.derecha}
              y1={y(clausula)}
              y2={y(clausula)}
              strokeDasharray="4 3"
              className="stroke-neutral-400"
            />
            <text x={M.izquierda + 3} y={y(clausula) + (clausula > (lo + hi) / 2 ? 10 : -3)} className="fill-neutral-300 text-[9px]">
              Cláusula
            </text>
          </g>
        )}
        <path d={linea} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-emerald-500" />
        {activo !== null && (
          <line x1={x(i)} x2={x(i)} y1={M.arriba} y2={ALTO - M.abajo} className="stroke-neutral-600" />
        )}
        <circle cx={x(i)} cy={y(v[i])} r={4} strokeWidth={2} className="fill-emerald-500 stroke-neutral-950" />
        <text x={M.izquierda} y={ALTO - 6} className="fill-neutral-500 text-[9px]">
          {fechaDe(t, 0)}
        </text>
        <text x={ANCHO - M.derecha} y={ALTO - 6} textAnchor="end" className="fill-neutral-500 text-[9px]">
          {fechaDe(t, v.length - 1)}
        </text>
      </svg>
    </figure>
  );
}
