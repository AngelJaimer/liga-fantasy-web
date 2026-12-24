"use client";

import { useEffect, useState } from "react";
import Dato from "@/components/Dato";
import { eur, fechaHora } from "@/lib/formato";
import { LIGA_API_URL, cargarPremios, type PremiosVivos } from "@/lib/ligaViva";
import { claveNombre, leerPagos } from "@/lib/sheet";
import { REGLAS, type PremiosEquipo } from "@/worker/src/premios";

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
    <div className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-neutral-600 text-sm shrink-0">{puesto}</span>
          <span className="font-medium truncate">{e.nombre}</span>
        </div>
        <span className={`text-xs shrink-0 ${pagado ? "text-emerald-400" : "text-neutral-500"}`}>
          {pagado === undefined ? "Pago sin dato" : pagado ? "Pagado" : "Sin pagar"}
        </span>
      </div>
      <div className="text-sm">
        {items.length === 0 ? (
          <span className="text-neutral-500">Sin premios todavía</span>
        ) : (
          <ul className="list-disc list-inside space-y-0.5 text-neutral-300">
            {items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between pt-1 border-t border-neutral-800/80 font-semibold">
        <Dato titulo="Total ganado">{eur(e.total)}</Dato>
        <div className="text-right">
          <Dato titulo="Neto">
            <span className={neto === null ? "" : neto < 0 ? "text-red-400" : "text-emerald-400"}>
              {eur(neto)}
            </span>
          </Dato>
        </div>
      </div>
    </div>
  );
}

export default function PremiosPage() {
  const [premios, setPremios] = useState<PremiosVivos | null>(null);
  const [pagos, setPagos] = useState<Map<string, boolean> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorPagos, setErrorPagos] = useState(false);

  useEffect(() => {
    leerPagos().then(setPagos, () => setErrorPagos(true));
    if (!LIGA_API_URL) return;
    cargarPremios().then(setPremios, (e) =>
      setError(e instanceof Error ? e.message : "Error desconocido")
    );
  }, []);

  const avisos = [
    premios && premios.faltan.length > 0 && `Falta el resultado de ${js(premios.faltan)}: los premios pueden cambiar.`,
    premios && premios.faltan.length === 0 && !premios.cuadra &&
      "Las jornadas no suman lo mismo que la clasificación general: conviene repasar los ganadores.",
    errorPagos && "No se pudo leer en el Google Sheet quién ha pagado.",
  ].filter((t): t is string => !!t);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Premios acumulados</h1>
        <p className="text-neutral-400 text-sm mt-1">
          De la liga principal, con los resultados reales de cada jornada
          {premios && `, leídos el ${fechaHora(Date.parse(premios.actualizadoEn))}`}. Del Google
          Sheet solo sale quién ha pagado.
        </p>
      </div>

      {!LIGA_API_URL && (
        <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-4 text-amber-200 text-sm">
          Falta conectar esta página con LaLiga Fantasy.
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-300 text-sm">
          No se pudieron leer los premios: {error}
        </p>
      )}
      {avisos.map((t) => (
        <p key={t} className="rounded-lg border border-amber-900 bg-amber-950/30 p-3 text-amber-200 text-sm">
          {t}
        </p>
      ))}
      {LIGA_API_URL && !premios && !error && (
        <p className="text-neutral-500 text-sm">Cargando premios…</p>
      )}

      {premios && (
        <>
          <div className="space-y-3">
            {premios.equipos.map((e, i) => (
              <TarjetaPremios
                key={e.nombre}
                e={e}
                puesto={i + 1}
                pagado={pagos?.get(claveNombre(e.nombre))}
                terminada={premios.terminada}
              />
            ))}
          </div>
          <div>
            <h2 className="font-semibold mb-2">Ganador de cada jornada</h2>
            <table className="w-full text-sm">
              <tbody>
                {premios.ganadores.toReversed().map((g) => (
                  <tr key={g.jornada} className="border-t border-neutral-800/60">
                    <td className="py-1.5 pr-3 text-neutral-500">J{g.jornada}</td>
                    <td className="break-words">{g.nombres.join(" y ")}</td>
                    <td className="text-right tabular-nums">{g.puntos} pts</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
