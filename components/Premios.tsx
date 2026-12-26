import { useEffect, useState } from "react";
import { Aviso, Cargando, FILAS, Info, useVerMas } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { eur } from "@/lib/formato";
import { LIGA_API_URL, cargarOperaciones, cargarPremios, type DatosVivos, type PremiosVivos } from "@/lib/ligaViva";
import { REGLAS, calcularPremios, type Premios as Resumen, type PremiosEquipo } from "@/worker/src/premios";

const js = (ns: number[]) => ns.map((n) => `J${n}`).join(", ");

const Ficha = ({ titulo, fuerte, children }: { titulo: string; fuerte?: boolean; children: React.ReactNode }) => (
  <li title={titulo} className={`rounded-md px-1.5 text-xs font-semibold leading-6 tabular-nums ${fuerte ? "bg-neutral-100 text-neutral-950" : "bg-neutral-800 text-neutral-200"}`}>
    <span className="sr-only">{titulo}: </span>
    {children}
  </li>
);

/** Lo ganado, en fichas: una por jornada y, resaltados, los premios especiales. */
function Logros({ e }: { e: PremiosEquipo }) {
  if (!e.jornadas.length && !e.reto77 && !e.mejorPuntuacion.length && !e.puestoFinal) return <p className="text-sm text-neutral-500">Aún nada</p>;
  return (
    <ul className="flex flex-wrap gap-1">
      {e.reto77 !== null && <Ficha titulo="Reto de los 77 puntos" fuerte>77 pts · J{e.reto77}</Ficha>}
      {e.mejorPuntuacion.length > 0 && <Ficha titulo="Mejor puntuación de la liga" fuerte>Récord · {js(e.mejorPuntuacion)}</Ficha>}
      {e.eurPuestoFinal > 0 && <Ficha titulo="Puesto final" fuerte>{e.puestoFinal}.º final</Ficha>}
      {e.jornadas.map((n) => <Ficha key={n} titulo="Jornada ganada">J{n}</Ficha>)}
    </ul>
  );
}

function Ranking({ equipos, cifra, propio }: { equipos: PremiosEquipo[]; cifra: (e: PremiosEquipo) => string; propio?: string }) {
  return (
    <ol className={FILAS}>
      {equipos.map((e, i) => (
        <li key={e.nombre} className={`flex gap-3 px-4 py-3 ${e.nombre === propio ? "bg-neutral-800/60" : ""}`}>
          <span className="w-5 shrink-0 font-cifra text-xl font-semibold leading-7 text-neutral-400">{i + 1}</span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-medium">{e.nombre}</span>
              <span className="shrink-0 font-cifra text-2xl font-semibold leading-7 tabular-nums">{cifra(e)}</span>
            </div>
            <Logros e={e} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Ganadores({ ganadores }: { ganadores: Resumen["ganadores"] }) {
  const [limite, verMas] = useVerMas(5);
  return (
    <section className="space-y-2">
      <h2 className="font-cifra text-xl font-semibold">Ganador de cada jornada</h2>
      <div className={FILAS}>
        <table className="w-full text-sm">
          <thead className="sr-only">
            <tr><th scope="col">Jornada</th><th scope="col">Ganador</th><th scope="col">Puntos</th></tr>
          </thead>
          <tbody className="divide-y divide-neutral-800">
            {ganadores.toReversed().slice(0, limite).map((g) => (
              <tr key={g.jornada}>
                <td className="w-14 py-2.5 pl-4 text-neutral-400">J{g.jornada}</td>
                <td className="break-words">{g.nombres.join(" y ")}</td>
                <td className="whitespace-nowrap pr-4 text-right font-semibold tabular-nums">{g.puntos}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {verMas(ganadores.length)}
      </div>
    </section>
  );
}

/** Las reglas son las del grupo de la principal: en las demás no hay euros. */
function JornadasGanadas({ datos, clave, ligaId }: { datos: DatosVivos; clave: string; ligaId: string }) {
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { equipos } = datos;
  useEffect(() => {
    let vigente = true;
    cargarOperaciones(clave, ligaId).then(
      ({ jornadas }) => {
        if (!vigente) return;
        const filas = Object.fromEntries(
          Object.entries(jornadas).map(([n, p]) => [n, Object.entries(p).map(([equipoId, puntos]) => ({ equipoId, puntos }))])
        );
        setResumen(calcularPremios(equipos, filas, Math.max(0, ...Object.keys(jornadas).map(Number))));
      },
      (e) => vigente && setError(e instanceof Error ? e.message : "Error desconocido")
    );
    return () => {
      vigente = false;
    };
  }, [clave, ligaId, equipos]);
  if (error) return <Aviso tono="error">No se pudieron leer las jornadas: {error}</Aviso>;
  if (!resumen) return <Cargando que="las jornadas" />;
  // Fuera del grupo solo cuentan las jornadas: ni reto ni récord.
  const orden = resumen.equipos
    .toSorted((a, b) => b.jornadas.length - a.jornadas.length)
    .map((e) => ({ ...e, reto77: null, mejorPuntuacion: [], eurPuestoFinal: 0, puestoFinal: null }));
  return (
    <>
      <Ranking equipos={orden} cifra={(e) => String(e.jornadas.length)} propio={equipos.find((e) => e.id === datos.miEquipo?.id)?.nombre} />
      <Ganadores ganadores={resumen.ganadores} />
    </>
  );
}

/** Los premios del grupo; en las demás ligas, quién ha ganado cada jornada. */
export default function Premios() {
  const { ligaId, clave, datos, conPremios, vuelta } = useLiga();
  const [premios, setPremios] = useState<PremiosVivos | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!conPremios || !LIGA_API_URL) return;
    cargarPremios().then(
      (p) => {
        setPremios(p);
        setError(null);
      },
      (e) => setError(e instanceof Error ? e.message : "Error desconocido")
    );
  }, [conPremios, vuelta]);

  if (!conPremios) {
    return datos && clave && ligaId !== null && (
      <div className="space-y-6"><JornadasGanadas key={ligaId} datos={datos} clave={clave} ligaId={ligaId} /></div>
    );
  }

  return (
    <div className="space-y-6">
      {!LIGA_API_URL && <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>}
      {error && <Aviso tono="error">No se pudieron leer los premios: {error}</Aviso>}
      {!!premios?.faltan.length && <Aviso>Falta el resultado de {js(premios.faltan)}: los premios pueden cambiar.</Aviso>}
      {premios && !premios.faltan.length && !premios.cuadra && <Aviso>Las jornadas no cuadran con la clasificación: conviene repasar los ganadores.</Aviso>}
      {LIGA_API_URL && !premios && !error && <Cargando que="los premios" />}
      {premios && (
        <>
          <section className="space-y-1">
            <div className="flex items-center justify-between">
              <h2 className="font-cifra text-xl font-semibold">Quién va ganando</h2>
              <Info titulo="Los premios">
                <ul className="space-y-2">
                  <li><b>{eur(REGLAS.jornada)}</b> por ganar una jornada</li>
                  <li><b>{eur(REGLAS.reto77)}</b> para el reto de los 77 puntos</li>
                  <li><b>{eur(REGLAS.mejorPuntuacion)}</b> por el récord de puntos en una jornada{!premios.terminada && ", que aún puede cambiar"}</li>
                  <li><b>{REGLAS.puestos.map((n) => eur(n)).join(", ")}</b> para los {REGLAS.puestos.length} primeros al acabar la liga</li>
                </ul>
                <p>Calculado con los resultados reales de cada jornada.</p>
              </Info>
            </div>
            <Ranking equipos={premios.equipos} cifra={(e) => eur(e.total)} propio={datos?.equipos.find((e) => e.id === datos.miEquipo?.id)?.nombre} />
          </section>
          <Ganadores ganadores={premios.ganadores} />
        </>
      )}
    </div>
  );
}
