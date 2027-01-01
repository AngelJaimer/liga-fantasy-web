import { useMemo, useState } from "react";
import Dato from "@/components/Dato";
import EstimadoYReal from "@/components/EstimadoYReal";
import Rendimiento from "@/components/Rendimiento";
import { Aviso, Desplegable, Etiqueta, FILAS, Hoja, Info, Segmentos, TARJETA, colorTitular } from "@/components/Ui";
import { sugerirOnce, type Once, type Previsto } from "@/lib/alineacion";
import { ESTADOS, clubCorto, fechaHora, puntos } from "@/lib/formato";
import type { FicheroAlineaciones, Partidos } from "@/lib/inteligencia";
import type { DatosVivos } from "@/lib/ligaViva";
import type { Rendimiento as DatosRendimiento } from "@/lib/rendimiento";
import { textoRestante } from "@/lib/robos";

const lista = new Intl.ListFormat("es");
const porciento = (n: number) => `${Math.round(n * 100)}%`;
/** Con menos, conviene mirarlo otra vez antes de cerrar. */
const DUDA = 0.6;
/** El mismo color que el %, para verlo de un vistazo. */
const ARO: Record<string, string> = { "text-emerald-400": "ring-emerald-400/80", "text-red-400": "ring-red-400/80", "text-neutral-100": "ring-neutral-400/60" };

/** En el campo caben cinco: una línea de seis se reparte en dos. */
const enFilas = (js: Previsto[]) => (js.length > 5 ? [js.slice(0, 3), js.slice(3)] : [js]);

/** Lo que no cabe en una ficha: por qué no suma. */
function motivo(j: Previsto): string | null {
  if (j.hecho) return "Ya jugó";
  if (!j.partido) return "Sin partido";
  return j.estado && j.estado !== "ok" && j.estado !== "doubtful" ? (ESTADOS[j.estado] ?? j.estado) : null;
}

function Ficha({ j, capitan, sigla, alPulsar }: { j: Previsto; capitan?: boolean; sigla?: string; alPulsar: () => void }) {
  return (
    <button type="button" onClick={alPulsar} className="group flex w-full min-w-0 flex-col items-center gap-1 text-center leading-tight">
      <span
        className={`relative grid size-12 place-items-center rounded-full bg-neutral-950 font-cifra text-xl font-semibold tabular-nums ring-2 group-hover:bg-neutral-800 ${j.titular === null || j.hecho ? "ring-neutral-400/60" : ARO[colorTitular(j.titular)]}`}
      >
        {puntos(j.puntos)}
        {capitan && (
          <span className="absolute -right-2 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-amber-300 px-1 font-sans text-[11px] font-bold text-neutral-950">
            C<span className="sr-only">apitán</span>
          </span>
        )}
      </span>
      <span className="w-full truncate text-[13px] font-medium text-neutral-50">{j.nombre}</span>
      <span className="w-full truncate text-xs text-neutral-300">
        {motivo(j) ?? (j.titular === null ? clubCorto(j.partido!.rival) : (
          <>
            <b className={colorTitular(j.titular)}>{j.supuesto && "~"}{porciento(j.titular)}</b>
            <span className="sr-only"> de ser titular</span>
          </>
        ))}
      </span>
      {(sigla || (j.partido && !j.hecho)) && <span className="w-full truncate text-[11px] text-neutral-400">{sigla ?? clubCorto(j.partido!.rival)}</span>}
    </button>
  );
}

function Campo({ o, ver }: { o: Once; ver: (j: Previsto) => void }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-emerald-950 px-2 py-5">
      {/* Las líneas del campo, de adorno. */}
      <div aria-hidden className="absolute inset-2 rounded-lg border border-emerald-700/40">
        <div className="absolute inset-x-0 top-1/2 border-t border-emerald-700/40" />
        <div className="absolute left-1/2 top-1/2 size-28 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-700/40" />
        <div className="absolute inset-x-1/4 bottom-0 h-16 border border-b-0 border-emerald-700/40" />
        <div className="absolute inset-x-1/4 top-0 h-16 border border-t-0 border-emerald-700/40" />
      </div>
      <div className="relative space-y-5">
        {[...o.lineas].reverse().flatMap(enFilas).map((fila, i) => (
          <ul key={i} className="mx-auto grid max-w-2xl justify-center gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, fila.length)}, minmax(0, 7rem))` }}>
            {fila.map((j) => <li key={j.id}><Ficha j={j} capitan={j === o.capitan} alPulsar={() => ver(j)} /></li>)}
          </ul>
        ))}
      </div>
    </div>
  );
}

function Detalle({ j, capitan, rendimiento, alCerrar }: { j: Previsto; capitan: boolean; rendimiento: DatosRendimiento | null; alCerrar: () => void }) {
  return (
    <Hoja titulo={j.nombre} alCerrar={alCerrar}>
      <div className="space-y-4 pt-2">
        <p className="text-sm text-neutral-300">
          {j.posicion}
          {j.club && ` · ${clubCorto(j.club)}`}
          {j.partido && !j.hecho && ` · ${j.partido.casa ? "en casa ante" : "fuera ante"} ${clubCorto(j.partido.rival)}, ${fechaHora(Date.parse(j.partido.fecha))}`}
        </p>
        <div className="grid grid-cols-3 gap-3">
          <Dato titulo={j.hecho ? "Puntos hechos" : "Estimado"}>{puntos(j.puntos)} pts{capitan && " ×2"}</Dato>
          {j.titular !== null && !j.hecho && <Dato titulo="Titular">{motivo(j) ?? `${j.supuesto ? "~" : ""}${porciento(j.titular)}`}</Dato>}
          {j.siTitular !== null && !j.hecho && <Dato titulo="Si es titular">{puntos(j.siTitular)} pts</Dato>}
          {j.titular === null && j.partido?.gana !== undefined && <Dato titulo="Gana su equipo">{porciento(j.partido.gana)}</Dato>}
          {j.titular === null && j.partido?.empata !== undefined && <Dato titulo="Empata">{porciento(j.partido.empata)}</Dato>}
        </div>
        {j.supuesto && <p className="text-sm text-neutral-400">Aún no se ha publicado si será titular: «~» sale de sus últimas 5 jornadas.</p>}
        <Rendimiento r={rendimiento && { ...rendimiento, titular: undefined }} />
      </div>
    </Hoja>
  );
}

const nombreFormacion = (o: Once) => o.formacion.join("-");

/** El once que se sugiere para la próxima jornada, con lo que se espera que sume. */
export default function Alineacion({ datos, miEquipo, partidos, onces, sinPartidos, sinOnces, enNegativo, rendimiento, clave, ligaId, ahora }: {
  datos: DatosVivos;
  miEquipo: string;
  partidos: Partidos | null;
  onces: FicheroAlineaciones | null;
  sinPartidos: boolean;
  sinOnces: boolean;
  enNegativo: boolean;
  rendimiento: (id: string) => DatosRendimiento | null;
  clave: string;
  ligaId: string;
  ahora: number;
}) {
  const [elegida, setElegida] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Previsto | null>(null);
  const s = useMemo(() => sugerirOnce(datos, miEquipo, partidos, onces, ahora), [datos, miEquipo, partidos, onces, ahora]);
  if (!s) {
    if (!partidos && !sinPartidos) return null;
    return <Aviso>{sinPartidos ? "No se pudieron cargar los partidos." : "Ahora mismo no hay datos para sugerir un once."}</Aviso>;
  }
  // Si la formación elegida ya no se puede hacer, vuelve la mejor.
  const o = s.opciones.find((x) => nombreFormacion(x) === elegida) ?? s.opciones[0];
  const once = o.lineas.flat();
  const dudas = once.filter((j) => j.titular !== null && j.titular < DUDA && !j.hecho);
  const dentro = new Set([...once, ...o.suplentes, ...(o.entrenador ? [o.entrenador] : [])]);
  const fuera = s.plantilla.filter((j) => !dentro.has(j)).sort((a, b) => b.puntos - a.puntos);
  const otros = [...once].filter((j) => j !== o.capitan).sort((a, b) => b.puntos - a.puntos).slice(0, 2);
  const banquillo = [...o.suplentes, ...(o.entrenador ? [o.entrenador] : [])];
  const SIGLAS: Record<string, string> = { Portero: "POR", Defensa: "DEF", Centrocampista: "CEN", Delantero: "DEL", Entrenador: "ENT" };
  return (
    <div className="space-y-4">
      <section className={`${TARJETA} flex items-start justify-between gap-3`}>
        <div>
          <h2 className="text-sm text-neutral-400">Jornada {s.jornada} · estimado</h2>
          <p className="font-cifra text-5xl font-semibold leading-none tabular-nums">{Math.round(o.total)} <span className="text-2xl text-neutral-400">pts</span></p>
          <p className="mt-1.5 text-sm text-neutral-300">Lo normal, entre {Math.round(o.bajo)} y {Math.round(o.alto)}</p>
          {dudas.length > 0 && <p className="text-sm text-amber-200">Duda{dudas.length > 1 && "s"}: {lista.format(dudas.map((j) => j.nombre))}</p>}
        </div>
        <div className="flex items-start gap-1 text-right text-sm text-neutral-400">
          <p className="whitespace-nowrap">Empieza en<br /><b className="text-neutral-100">{textoRestante(s.empieza - ahora)}</b></p>
          <Info titulo="Cómo se calcula">
            <p>
              El número de cada jugador son los puntos que se espera que sume: lo que hace cuando es titular, el rival, y la
              probabilidad de que juegue.
            </p>
            <p>El % es la probabilidad de ser titular, según FútbolFantasy. Cambia hasta poco antes de cada partido: vuelve a mirarlo antes de que empiece la jornada.</p>
            {(s.funciones.capitan || s.funciones.banquillo || s.funciones.entrenador) && (
              <ul className="list-disc space-y-1 pl-4">
                {s.funciones.capitan && <li>El capitán puntúa doble.</li>}
                {s.funciones.banquillo && <li>Un suplente entra si un titular de su línea no juega nada. Por eso a veces compensa arriesgar con una duda.</li>}
                {s.funciones.entrenador && <li>El entrenador suma 5 si gana, 2 si empata y 0 si pierde.</li>}
              </ul>
            )}
            <p>Probado con 10 jornadas ya jugadas: 8 de cada 10 veces, el total cae entre las dos cifras de «lo normal».</p>
          </Info>
        </div>
      </section>

      {o.huecos > 0 && <Aviso tono="error">Te {o.huecos === 1 ? "falta 1 jugador" : `faltan ${o.huecos} jugadores`} para un once completo. Si no fichas, no puntúas.</Aviso>}
      {enNegativo && <Aviso>Estás en negativo: si sigues así al empezar la jornada, no puntúas.</Aviso>}
      {sinOnces && <Aviso>No se pudo leer quién será titular: los % salen de las últimas jornadas.</Aviso>}

      <Segmentos
        opciones={s.opciones.map((x) => [nombreFormacion(x), nombreFormacion(x), Math.round(x.total)] as const)}
        valor={nombreFormacion(o)}
        onCambio={setElegida}
        etiqueta="Formación y puntos estimados"
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Campo o={o} ver={setAbierto} />
        <div className="space-y-4">
          {o.capitan && (
            <section className={`${TARJETA} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <h2 className="text-sm text-neutral-400">Capitán</h2>
                <p className="truncate text-lg font-semibold">{o.capitan.nombre}</p>
                <p className="text-sm text-neutral-300">Si no: {otros.map((j) => `${j.nombre} (${puntos(j.puntos)})`).join(", ")}</p>
              </div>
              <p className="shrink-0 whitespace-nowrap font-cifra text-2xl font-semibold tabular-nums text-amber-300">+{puntos(o.capitan.puntos)}<span className="text-base"> pts</span></p>
            </section>
          )}
          {banquillo.length > 0 && (
            <section className={TARJETA}>
              <h2 className="mb-3 text-sm text-neutral-400">{lista.format([...(o.suplentes.length ? ["Banquillo"] : []), ...(o.entrenador ? [o.suplentes.length ? "entrenador" : "Entrenador"] : [])])}</h2>
              <ul className="grid grid-cols-5 gap-1">
                {banquillo.map((j) => <li key={j.id}><Ficha j={j} sigla={SIGLAS[j.posicion]} alPulsar={() => setAbierto(j)} /></li>)}
              </ul>
            </section>
          )}
          {s.funciones.entrenador && !o.entrenador && <p className="px-1 text-sm text-neutral-400">{datos.entrenadores ? "No tienes entrenador: te puede dar hasta 5 puntos." : "El entrenador saldrá cuando se actualicen los datos."}</p>}
          {fuera.length > 0 && (
            <div className={FILAS}>
              <Desplegable resumen={<span className="text-sm">Se quedan fuera <span className="text-neutral-400">{fuera.length}</span></span>}>
                <ul className="divide-y divide-neutral-800">
                  {fuera.map((j) => (
                    <li key={j.id}>
                      <button type="button" onClick={() => setAbierto(j)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm">
                        <span className="min-w-0 truncate"><span className="text-neutral-400">{SIGLAS[j.posicion]}</span> {j.nombre}</span>
                        <span className="flex shrink-0 items-center gap-3 tabular-nums">
                          {motivo(j) ? <Etiqueta tono="cuidado">{motivo(j)}</Etiqueta> : j.titular !== null && <span className={colorTitular(j.titular)}>{j.supuesto && "~"}{porciento(j.titular)}</span>}
                          <span className="w-12 text-right">{puntos(j.puntos)} pts</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Desplegable>
            </div>
          )}
          <EstimadoYReal key={ligaId} clave={clave} ligaId={ligaId} equipoId={miEquipo} partidos={partidos!} jornada={s.jornada} />
        </div>
      </div>
      {abierto && <Detalle key={abierto.id} j={abierto} capitan={abierto === o.capitan} rendimiento={rendimiento(abierto.id)} alCerrar={() => setAbierto(null)} />}
    </div>
  );
}
