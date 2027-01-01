import { useEffect, useState } from "react";
import { Aviso, Desplegable, FILAS, Info } from "@/components/Ui";
import { desvioPorJugador, resultadoReal, type Estimacion, type Estimaciones } from "@/lib/alineacion";
import { puntos } from "@/lib/formato";
import type { Partidos } from "@/lib/inteligencia";
import { cargarEstimaciones } from "@/lib/ligaViva";

function Jornada({ e, equipoId, partidos, sumo }: {
  e: Estimacion; equipoId: string; partidos: Partidos; sumo: number | undefined;
}) {
  const equipo = e.equipos[equipoId];
  const r = resultadoReal(e, equipoId, partidos);
  if (!equipo || !r) return null;
  const nombre = (id: string) => partidos.historial?.[id]?.nombre ?? "?";
  const real = (id: string) => partidos.historial?.[id]?.puntos[e.jornada - 1] ?? null;
  const doble = (id: string) => (id === equipo.capitan ? 2 : 1);
  const sumado = (id: string) => {
    const n = real(id);
    return n === null ? "—" : n * doble(id);
  };
  const desvio = desvioPorJugador(e, partidos);
  return (
    <li>
      <Desplegable
        resumen={
          <div className="flex items-center justify-between gap-3">
            <span>J{e.jornada}{r.faltan > 0 && <span className="text-sm text-neutral-400"> · faltan {r.faltan}</span>}</span>
            <span className="tabular-nums"><span className="text-neutral-400">{Math.round(equipo.total)} →</span> <b className="text-lg">{r.puntos}</b> pts</span>
          </div>
        }
      >
        <ul className="divide-y divide-neutral-800 text-sm">
          {[...equipo.lineas.flat(), ...(equipo.entrenador ? [equipo.entrenador] : [])].map((id) => (
            <li key={id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">
                {nombre(id)}{id === equipo.capitan && <span className="text-amber-300"> C×2</span>}
                {r.entraron[id] && <span className="text-neutral-400"> · entra {nombre(r.entraron[id])} ({real(r.entraron[id])})</span>}
              </span>
              <span className="shrink-0 tabular-nums">
                {/* Del entrenador solo se guarda la media de sus tres resultados, que no dice nada suelta. */}
                {id !== equipo.entrenador && <span className="text-neutral-400">{puntos((e.jugadores[id]?.[0] ?? 0) * doble(id))} → </span>}
                {sumado(id)}
              </span>
            </li>
          ))}
        </ul>
        {sumo !== undefined && <p className="text-sm">Con lo que alineó de verdad sumó <b>{sumo} pts</b>.</p>}
        {desvio && <p className="text-sm text-neutral-400">En los {desvio.jugadores} jugadores de la liga, la estimación se desvió {puntos(desvio.desvio)} puntos de media.</p>}
      </Desplegable>
    </li>
  );
}

/** Lo que se estimó antes de cada jornada y lo que habría sumado ese once. */
export default function EstimadoYReal({ clave, ligaId, equipoId, partidos, jornada }: {
  clave: string; ligaId: string; equipoId: string; partidos: Partidos; /** La próxima. */ jornada: number;
}) {
  const [leidas, setLeidas] = useState<Estimaciones | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let sigue = true;
    cargarEstimaciones(clave, ligaId).then((x) => sigue && setLeidas(x), (e) => sigue && setError(e.message));
    return () => {
      sigue = false;
    };
  }, [clave, ligaId]);
  const empezadas = (leidas?.estimaciones ?? [])
    .filter((e) => resultadoReal(e, equipoId, partidos))
    .sort((a, b) => b.jornada - a.jornada);
  return (
    <section>
      <div className="flex items-center justify-between px-1">
        <h2 className="font-cifra text-xl font-semibold">Estimado y real</h2>
        <Info titulo="Estimado y real">
          <p>Justo antes de cada jornada se guarda el once sugerido, con sus puntos. Después se compara con lo que esos jugadores suman de verdad.</p>
          <p>Los puntos reales se leen una vez al día.</p>
        </Info>
      </div>
      {error && <Aviso>No se pudieron leer las estimaciones guardadas: {error}</Aviso>}
      {empezadas.length > 0
        ? <ul className={FILAS}>{empezadas.map((e) => <Jornada key={e.jornada} e={e} equipoId={equipoId} partidos={partidos} sumo={leidas?.reales[e.jornada]?.[equipoId]} />)}</ul>
        : !error && <p className="px-1 text-sm text-neutral-400">La primera comparación será la de la jornada {jornada}.</p>}
    </section>
  );
}
