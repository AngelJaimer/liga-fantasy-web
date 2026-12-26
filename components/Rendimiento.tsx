import { colorTitular } from "@/components/Ui";
import { clubCorto } from "@/lib/formato";
import type { Rendimiento as Datos } from "@/lib/rendimiento";

const colorPuntos = (p: number) =>
  p >= 10 ? "bg-emerald-400 text-neutral-950" : p >= 5 ? "bg-emerald-400/20 text-emerald-200" : p > 0 ? "bg-neutral-800 text-neutral-100" : "bg-red-400/20 text-red-300";

/** Los puntos de una jornada; en rayado si no jugó. */
const Jornada = ({ puntos, jornada }: { puntos: number | null; jornada: number }) => (
  <li
    title={`Jornada ${jornada}`}
    className={`grid h-6 w-7 place-items-center rounded-md text-xs font-semibold tabular-nums ${puntos === null ? "border border-dashed border-neutral-700 text-neutral-500" : colorPuntos(puntos)}`}
  >
    <span className="sr-only">Jornada {jornada}: </span>
    {puntos ?? <><span aria-hidden>–</span><span className="sr-only">no jugó</span></>}
  </li>
);

/** Una línea: puntos, últimas cuatro jornadas, amarillas y si será titular en el próximo partido. */
export default function Rendimiento({ r }: { r: Datos | null }) {
  if (!r) return null;
  return (
    <div className="space-y-2 text-xs text-neutral-400">
    <div className="flex items-center justify-between gap-3">
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="min-w-9 whitespace-nowrap">
          <span className="font-cifra text-xl font-semibold leading-none tabular-nums text-neutral-100">{r.total ?? "—"}</span> pts
        </span>
        {r.ultimas.length > 0 && (
          <ol aria-label="Últimas jornadas" className="flex gap-1">
            {r.ultimas.map((x) => <Jornada key={x.jornada} {...x} />)}
          </ol>
        )}
        {r.amarillas !== null && (
          <span
            title={r.apercibido ? "Con otra amarilla se pierde un partido" : undefined}
            className={`flex items-center gap-1 text-sm font-semibold tabular-nums ${r.apercibido ? "text-amber-300" : r.amarillas ? "text-neutral-200" : "text-neutral-500"}`}
          >
            <span aria-hidden className={`h-3.5 w-2.5 rounded-[2px] ${r.amarillas ? "bg-yellow-400" : "border border-neutral-600"}`} />
            {r.amarillas}
            {r.apercibido && <span aria-hidden>!</span>}
            <span className="sr-only"> amarillas{r.apercibido && ", a una de la sanción"}</span>
          </span>
        )}
      </div>
      {r.titular !== undefined && (
        <div className="min-w-0 text-right leading-tight">
          <div className="whitespace-nowrap">
            {r.titular === null ? "Titular: sin dato" : <><span className={`text-sm font-semibold tabular-nums ${colorTitular(r.titular)}`}>{Math.round(r.titular * 100)}%</span> titular</>}
          </div>
          {r.rival && <div className="truncate">ante {clubCorto(r.rival)}</div>}
        </div>
      )}
    </div>
    {r.adelantados.map((a) => (
      <p key={a.jornada} className={`rounded-lg px-2.5 py-1.5 text-sm ${a.puntos >= 8 ? "bg-emerald-400/15 text-emerald-200" : "bg-neutral-800 text-neutral-300"}`}>
        Ya tiene <b>{a.puntos} pts</b> en la J{a.jornada}
        {a.fecha !== null && ` · ${new Date(a.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}`}
      </p>
    ))}
    </div>
  );
}

/** Qué es cada cosa de esa línea, para las hojas de ayuda. */
export const Leyenda = ({ leido }: { leido: string | null }) => (
  <div className="space-y-3">
    <h3 className="pt-2 font-semibold text-neutral-100">La línea de cada jugador</h3>
    <Rendimiento
      r={{ total: 81, ultimas: [{ jornada: 14, puntos: 12 }, { jornada: 15, puntos: 6 }, { jornada: 16, puntos: null }, { jornada: 17, puntos: -1 }], amarillas: 4, apercibido: true, titular: 0.9, rival: "Real Betis", adelantados: [] }}
    />
    <p>
      Puntos de la temporada, los de las 4 últimas jornadas (la más reciente, a la derecha; «–» si no jugó) y amarillas. Con «!»,
      una más y se pierde un partido.
    </p>
    <p>
      «Ya tiene…» son puntos de un partido adelantado: contarán en esa jornada futura para quien lo tenga alineado.
    </p>
    <p>
      El % es la probabilidad de salir de inicio en su próximo partido, según FútbolFantasy{leido ? `, leída ${leido}` : ". Ahora mismo no se pudo leer"}.
    </p>
  </div>
);

