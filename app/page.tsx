"use client";

import { useEffect, useState } from "react";
import EstadoLiga from "@/components/EstadoLiga";
import { Aviso, Cargando, Explicacion, REJILLA, TARJETA, Titulo } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { eur } from "@/lib/formato";
import { LIGA_API_URL, cargarOperaciones, cargarPremios, type DatosVivos, type PremiosVivos } from "@/lib/ligaViva";
import { claveNombre, leerPagos } from "@/lib/sheet";
import { REGLAS, calcularPremios, type Premios, type PremiosEquipo } from "@/worker/src/premios";

const js = (ns: number[]) => ns.map((n) => `J${n}`).join(", ");

function TarjetaPremios({
  e,
  puesto,
  pagado,
  terminada,
}: {
  e: PremiosEquipo;
  puesto: number;
  /** undefined si no se sabe: el Sheet no carga o no tiene ese nombre. */
  pagado: boolean | undefined;
  terminada: boolean;
}) {
  const items = [
    e.eurJornadas > 0 && `${eur(e.eurJornadas)} en jornadas ganadas (${js(e.jornadas)})`,
    e.reto77 !== null && `Reto 77 puntos en J${e.reto77} (${eur(e.eurReto77)})`,
    e.eurMejorPuntuacion > 0 &&
      `Mejor puntuación de la liga en ${js(e.mejorPuntuacion)} (${eur(e.eurMejorPuntuacion)}${terminada ? "" : ", provisional"})`,
    e.eurPuestoFinal > 0 && `Puesto ${e.puestoFinal} final (${eur(e.eurPuestoFinal)})`,
  ].filter((t): t is string => !!t);
  const neto = pagado === undefined ? null : e.total - (pagado ? REGLAS.entrada : 0);

  return (
    <li className={`${TARJETA} space-y-3`}>
      <div className="flex items-start gap-3">
        <span className="w-6 shrink-0 font-cifra text-2xl font-semibold text-neutral-400">{puesto}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{e.nombre}</div>
          <div className={`text-sm ${pagado ? "text-emerald-400" : pagado === false ? "text-amber-300" : "text-neutral-400"}`}>
            {pagado === undefined ? "Pago sin dato" : pagado ? "Entrada pagada" : "Entrada sin pagar"}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-cifra text-2xl font-semibold leading-tight tabular-nums">{eur(e.total)}</div>
          {neto !== null && (
            <div className="text-sm text-neutral-400">
              neto <span className={`tabular-nums ${neto < 0 ? "text-red-400" : "text-emerald-400"}`}>{eur(neto)}</span>
            </div>
          )}
        </div>
      </div>
      {items.length > 0 && (
        <ul className="list-outside list-disc space-y-0.5 pl-13 text-sm text-neutral-300">
          {items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Ganadores({ ganadores }: { ganadores: Premios["ganadores"] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-cifra text-2xl font-semibold">Ganador de cada jornada</h2>
      <table className="w-full rounded-xl text-sm">
        <thead className="sr-only">
          <tr><th scope="col">Jornada</th><th scope="col">Ganador</th><th scope="col">Puntos</th></tr>
        </thead>
        <tbody>
          {ganadores.toReversed().map((g) => (
            <tr key={g.jornada} className="border-t border-neutral-800">
              <td className="w-12 py-2.5 text-neutral-400">J{g.jornada}</td>
              <td className="break-words">{g.nombres.join(" y ")}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{g.puntos} pts</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Las reglas y los pagos son los del grupo de la principal: en las demás no hay euros. */
function JornadasGanadas({ datos, clave, ligaId, conEuros }: { datos: DatosVivos; clave: string; ligaId: string; conEuros?: string }) {
  const [resumen, setResumen] = useState<Premios | null>(null);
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
  const orden = resumen.equipos.toSorted((a, b) => b.jornadas.length - a.jornadas.length);
  return (
    <>
      <p className="text-sm text-neutral-400">
        {conEuros && `Los premios en euros son solo de ${conEuros}. `}Quién ha ganado más jornadas.
      </p>
      <ul className={REJILLA}>
        {orden.map((e) => (
          <li key={e.nombre} className={`${TARJETA} flex items-center justify-between gap-3`}>
            <div className="min-w-0">
              <div className="truncate font-medium">{e.nombre}</div>
              <div className="text-sm text-neutral-400">{e.jornadas.length ? js(e.jornadas) : "Ninguna todavía"}</div>
            </div>
            <span className="font-cifra text-3xl font-semibold">{e.jornadas.length}</span>
          </li>
        ))}
      </ul>
      <Ganadores ganadores={resumen.ganadores} />
    </>
  );
}

export default function PremiosPage() {
  const { ligaId, ligas, clave, datos, ahora, conPremios, vuelta } = useLiga();
  const [premios, setPremios] = useState<PremiosVivos | null>(null);
  const [pagos, setPagos] = useState<Map<string, boolean> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorPagos, setErrorPagos] = useState(false);

  useEffect(() => {
    if (!conPremios) return;
    leerPagos().then(setPagos, () => setErrorPagos(true));
    if (!LIGA_API_URL) return;
    cargarPremios().then(
      (p) => {
        setPremios(p);
        setError(null);
      },
      (e) => setError(e instanceof Error ? e.message : "Error desconocido")
    );
  }, [conPremios, vuelta]);

  const avisos = [
    premios && premios.faltan.length > 0 && `Falta el resultado de ${js(premios.faltan)}: los premios pueden cambiar.`,
    premios && premios.faltan.length === 0 && !premios.cuadra &&
      "Las jornadas no suman lo mismo que la clasificación general: conviene repasar los ganadores.",
    errorPagos && "No se pudo leer en el Google Sheet quién ha pagado.",
  ].filter((t): t is string => !!t);

  if (!conPremios) {
    return (
      <div className="space-y-5">
        <Titulo actualizado={datos?.actualizadoEn} ahora={ahora}>Jornadas ganadas</Titulo>
        <EstadoLiga />
        {datos && clave && ligaId !== null && (
          <JornadasGanadas key={ligaId} datos={datos} clave={clave} ligaId={ligaId} conEuros={ligas.find((l) => l.premios !== false)?.nombre} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Titulo actualizado={premios?.actualizadoEn} ahora={ahora}>Premios</Titulo>
      {!LIGA_API_URL && <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>}
      {error && <Aviso tono="error">No se pudieron leer los premios: {error}</Aviso>}
      {avisos.map((t) => (
        <Aviso key={t}>{t}</Aviso>
      ))}
      {LIGA_API_URL && !premios && !error && <Cargando que="los premios" />}

      {premios && (
        <>
          <ol className={REJILLA}>
            {premios.equipos.map((e, i) => (
              <TarjetaPremios
                key={e.nombre}
                e={e}
                puesto={i + 1}
                pagado={pagos?.get(claveNombre(e.nombre))}
                terminada={premios.terminada}
              />
            ))}
          </ol>
          <Ganadores ganadores={premios.ganadores} />
          <Explicacion>
            <p>
              Con los resultados reales de cada jornada y las reglas de la hoja del grupo. El neto descuenta los{" "}
              {eur(REGLAS.entrada)} de la entrada a quien ya la ha pagado. Del Google Sheet solo sale quién ha pagado.
            </p>
          </Explicacion>
        </>
      )}
    </div>
  );
}
