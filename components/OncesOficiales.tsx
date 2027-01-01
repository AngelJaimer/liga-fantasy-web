import { Desplegable, FILAS, colorTitular } from "@/components/Ui";
import { primerPartido, type Once, type Previsto, type Sugerencia } from "@/lib/alineacion";
import { clubCorto, fechaHora } from "@/lib/formato";
import type { Partidos } from "@/lib/inteligencia";

const ALINEACIONES = "https://www.futbolfantasy.com/laliga/posibles-alineaciones";

const Porciento = ({ j }: { j: Previsto }) => (
  <b className={`tabular-nums ${colorTitular(j.titular!)}`}>{j.supuesto && "~"}{Math.round(j.titular! * 100)}%</b>
);

/** Cuándo salen los onces del primer partido y a quién mirar: es lo único seguro antes de que empiece la jornada. */
export default function OncesOficiales({ s, o, partidos, ahora, ver }: {
  s: Sugerencia; o: Once; partidos: Partidos; ahora: number; ver: (j: Previsto) => void;
}) {
  const p = primerPartido(s, o, partidos);
  if (!p) return null;
  const nombres = p.partidos.map(([local, visitante]) => `${clubCorto(local)} – ${clubCorto(visitante)}`).join(" y ");
  const cuando = <time dateTime={new Date(p.oficiales).toISOString()} className="font-medium text-neutral-50">{fechaHora(p.oficiales)}</time>;
  const todos = [...p.once.map((x) => x.jugador), ...p.otros];
  return (
    <div className={FILAS}>
      <Desplegable
        resumen={
          <>
            <p>Onces oficiales: {cuando}</p>
            <p className="text-sm text-neutral-400">{nombres} · {todos.length ? todos.map((j) => j.nombre).join(", ") : "no tienes a nadie"}</p>
          </>
        }
      >
        {p.once.length > 0 && (
          <ul className="divide-y divide-neutral-800">
            {p.once.map(({ jugador, recambio }) => (
              <li key={jugador.id}>
                <button type="button" onClick={() => ver(jugador)} className="min-h-11 w-full py-2 text-left">
                  <span className="flex justify-between gap-3">{jugador.nombre} <Porciento j={jugador} /></span>
                  <span className="text-sm text-neutral-400">{recambio ? `Si no sale: ${recambio.nombre}` : "No tienes recambio en su posición"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {p.otros.length > 0 && (
          <p className="text-sm text-neutral-300">
            Fuera del once: {p.otros.map((j, i) => <span key={j.id}>{i > 0 && ", "}{j.nombre} <Porciento j={j} /></span>)}. Si salen de titulares, quizá te compense ponerlos.
          </p>
        )}
        <p className="text-sm text-neutral-400">
          La hora es la tuya. Salen más o menos una hora antes del partido{ahora >= p.oficiales && ", así que ya deberían estar"}. Aquí el % puede tardar en cambiar:{" "}
          <a href={ALINEACIONES} target="_blank" rel="noopener noreferrer" className="text-neutral-100 underline underline-offset-4">míralos en FútbolFantasy</a>.
        </p>
      </Desplegable>
    </div>
  );
}
