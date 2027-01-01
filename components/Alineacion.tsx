import { useMemo, useState } from "react";
import Dato from "@/components/Dato";
import EstimadoYReal from "@/components/EstimadoYReal";
import OncesOficiales from "@/components/OncesOficiales";
import Rendimiento from "@/components/Rendimiento";
import { Aviso, Desplegable, Etiqueta, FILAS, Hoja, Info, Segmentos, Selector, TARJETA, colorTitular } from "@/components/Ui";
import { resultadosEntrenador, sugerirOnce, type Once, type Previsto } from "@/lib/alineacion";
import { ESTADOS, clubCorto, fechaHora, puntos } from "@/lib/formato";
import type { FicheroAlineaciones, Partidos } from "@/lib/inteligencia";
import type { DatosVivos } from "@/lib/ligaViva";
import type { Rendimiento as DatosRendimiento } from "@/lib/rendimiento";
import { textoRestante } from "@/lib/robos";
import { useGuardado } from "@/lib/useGuardado";

const lista = new Intl.ListFormat("es");
const porciento = (n: number) => `${Math.round(n * 100)}%`;
/** Con menos, conviene mirarlo otra vez antes de cerrar. */
const DUDA = 0.6;
/** El mismo color que el %, para verlo de un vistazo. */
const ARO: Record<string, string> = { "text-emerald-400": "ring-emerald-400/80", "text-red-400": "ring-red-400/80", "text-neutral-100": "ring-neutral-400/60" };

const CIFRAS = [["esperados", "Esperados"], ["promedio", "Promedio"]] as const;
type Cifra = (typeof CIFRAS)[number][0];
const IDS_CIFRA = CIFRAS.map(([id]) => id);

/** Un entrenador solo puede sumar 5, 2 o 0: se enseña lo más probable. */
const probableDe = (j: Previsto) => (j.titular === null && j.partido && !j.hecho ? resultadosEntrenador(j.partido)[0] : null);

/** El número que se ve de cada uno; el capitán cuenta doble. */
function cifraDe(j: Previsto, cifra: Cifra, capitan = false): string {
  const probable = probableDe(j);
  if (probable && cifra === "esperados") return String(probable.puntos);
  const n = cifra === "promedio" ? j.promedio : j.puntos;
  return n === null ? "–" : puntos(capitan ? 2 * n : n);
}

/** En el campo caben cinco: una línea de seis se reparte en dos. */
const enFilas = (js: Previsto[]) => (js.length > 5 ? [js.slice(0, 3), js.slice(3)] : [js]);

/** Lo que no cabe en una ficha: por qué no suma. */
function motivo(j: Previsto): string | null {
  if (j.hecho) return "Ya jugó";
  if (!j.partido) return "Sin partido";
  return j.estado && j.estado !== "ok" && j.estado !== "doubtful" ? (ESTADOS[j.estado] ?? j.estado) : null;
}

function Ficha({ j, cifra, capitan, sigla, alPulsar }: { j: Previsto; cifra: Cifra; capitan?: boolean; sigla?: string; alPulsar: () => void }) {
  const probable = probableDe(j);
  return (
    <button type="button" onClick={alPulsar} className="group flex w-full min-w-0 flex-col items-center gap-1 text-center leading-tight">
      <span
        className={`relative grid size-12 place-items-center rounded-full bg-neutral-950 font-cifra text-xl font-semibold tabular-nums ring-2 group-hover:bg-neutral-800 ${j.titular === null || j.hecho ? "ring-neutral-400/60" : ARO[colorTitular(j.titular)]}`}
      >
        {cifraDe(j, cifra, capitan)}
        {capitan && (
          <span className="absolute -right-4 -top-1.5 grid h-5 place-items-center rounded-full bg-amber-300 px-1.5 font-sans text-[11px] font-bold text-neutral-950">
            <span aria-hidden>C×2</span><span className="sr-only">Capitán, puntúa doble</span>
          </span>
        )}
      </span>
      <span className="w-full truncate text-[13px] font-medium text-neutral-50">{j.nombre}</span>
      <span className="w-full truncate text-xs text-neutral-300">
        {motivo(j) ?? (j.titular === null ? <b className="text-neutral-100">{porciento(probable!.prob)}</b> : (
          <>
            <b className={colorTitular(j.titular)}>{j.supuesto && "~"}{porciento(j.titular)}</b>
            <span className="sr-only"> de ser titular</span>
          </>
        ))}
      </span>
      {(sigla || (j.partido && !j.hecho)) && <span className="w-full truncate text-[11px] text-neutral-400">{probable?.que ?? sigla ?? clubCorto(j.partido!.rival)}</span>}
    </button>
  );
}

function Campo({ o, cifra, ver }: { o: Once; cifra: Cifra; ver: (j: Previsto) => void }) {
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
        {/* Como en la app de LaLiga: el portero arriba. */}
        {o.lineas.flatMap(enFilas).map((fila, i) => (
          <ul key={i} className="mx-auto grid max-w-2xl justify-center gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, fila.length)}, minmax(0, 7rem))` }}>
            {fila.map((j) => <li key={j.id}><Ficha j={j} cifra={cifra} capitan={j === o.capitan} alPulsar={() => ver(j)} /></li>)}
          </ul>
        ))}
      </div>
    </div>
  );
}

function Detalle({ j, capitan, rendimiento, alCerrar }: { j: Previsto; capitan: boolean; rendimiento: DatosRendimiento | null; alCerrar: () => void }) {
  const resultados = probableDe(j) ? resultadosEntrenador(j.partido!) : null;
  return (
    <Hoja titulo={j.nombre} alCerrar={alCerrar}>
      <div className="space-y-4 pt-2">
        <p className="text-sm text-neutral-300">
          {j.posicion}
          {j.club && ` · ${clubCorto(j.club)}`}
          {j.partido && !j.hecho && ` · ${j.partido.casa ? "en casa ante" : "fuera ante"} ${clubCorto(j.partido.rival)}, ${fechaHora(Date.parse(j.partido.fecha))}`}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Dato titulo={j.hecho ? "Puntos hechos" : resultados ? "Más probable" : "Esperados"}>{cifraDe(j, "esperados")} pts</Dato>
          <Dato titulo="Promedio">{cifraDe(j, "promedio")} pts</Dato>
          {capitan && <Dato titulo="Esperados de capitán"><span className="text-amber-300">{cifraDe(j, "esperados", true)} pts</span></Dato>}
          {j.titular !== null && !j.hecho && <Dato titulo="Titular">{motivo(j) ?? `${j.supuesto ? "~" : ""}${porciento(j.titular)}`}</Dato>}
          {j.siTitular !== null && !j.hecho && <Dato titulo="Si es titular">{puntos(j.siTitular)} pts</Dato>}
        </div>
        {resultados && (
          <>
            <div className="grid grid-cols-3 gap-3">
              {resultados.map((r) => <Dato key={r.que} titulo={`${r.que} · ${r.puntos} pts`}>{porciento(r.prob)}</Dato>)}
            </div>
            <p className="text-sm text-neutral-400">En el total del once cuenta la media de los tres: {puntos(j.puntos)} pts.</p>
          </>
        )}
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
  const [cifra, setCifra] = useGuardado<Cifra>("liga-fantasy-once-puntos", IDS_CIFRA, "esperados");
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
  const fuera = s.plantilla.filter((j) => !dentro.has(j)).sort((a, b) => (cifra === "promedio" ? (b.promedio ?? 0) - (a.promedio ?? 0) : b.puntos - a.puntos));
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
              <b>Esperados:</b> los puntos que se espera que sume cada uno en este partido. Cuentan lo que hace cuando es titular,
              el rival y la probabilidad de que juegue. Con ellos se eligen el once y el total.
            </p>
            <p><b>Promedio:</b> su media por jornada esta temporada, la misma que da LaLiga. No sabe contra quién juega ni si jugará.</p>
            <p>El % es la probabilidad de ser titular, según FútbolFantasy. Cambia hasta poco antes de cada partido: vuelve a mirarlo antes de que empiece la jornada.</p>
            {(s.funciones.capitan || s.funciones.banquillo || s.funciones.entrenador) && (
              <ul className="list-disc space-y-1 pl-4">
                {s.funciones.capitan && <li>El capitán puntúa doble: su número ya sale multiplicado por 2.</li>}
                {s.funciones.banquillo && <li>Un suplente entra si un titular de su línea no juega nada. Por eso, si se gana bastante, el once puede arriesgar con una duda.</li>}
                {s.funciones.entrenador && <li>El entrenador suma 5 si gana, 2 si empata y 0 si pierde. Se ve lo más probable, y en el total cuenta la media de los tres.</li>}
              </ul>
            )}
            <p>Probado con 10 jornadas ya jugadas: 8 de cada 10 veces, el total cae entre las dos cifras de «lo normal».</p>
          </Info>
        </div>
      </section>

      {o.huecos > 0 && <Aviso tono="error">Te {o.huecos === 1 ? "falta 1 jugador" : `faltan ${o.huecos} jugadores`} para un once completo. Si no fichas, no puntúas.</Aviso>}
      {enNegativo && <Aviso>Estás en negativo: si sigues así al empezar la jornada, no puntúas.</Aviso>}
      {sinOnces && <Aviso>No se pudo leer quién será titular: los % salen de las últimas jornadas.</Aviso>}

      <OncesOficiales s={s} o={o} partidos={partidos!} ahora={ahora} ver={setAbierto} />

      <Segmentos
        opciones={s.opciones.map((x) => [nombreFormacion(x), nombreFormacion(x), Math.round(x.total)] as const)}
        valor={nombreFormacion(o)}
        onCambio={setElegida}
        etiqueta="Formación y puntos estimados"
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <Selector opciones={CIFRAS} valor={cifra} onCambio={setCifra} etiqueta="Puntos" />
          <Campo o={o} cifra={cifra} ver={setAbierto} />
        </div>
        <div className="space-y-4">
          {o.capitan && (
            <section className={`${TARJETA} flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <h2 className="text-sm text-neutral-400">Capitán · puntúa doble</h2>
                <p className="truncate text-lg font-semibold">{o.capitan.nombre}</p>
                <p className="text-sm text-neutral-300">Si no: {otros.map((j) => `${j.nombre} (${cifraDe(j, cifra, true)})`).join(", ")}</p>
              </div>
              <p className="shrink-0 whitespace-nowrap font-cifra text-2xl font-semibold tabular-nums text-amber-300">{cifraDe(o.capitan, cifra, true)}<span className="text-base"> pts</span></p>
            </section>
          )}
          {banquillo.length > 0 && (
            <section className={TARJETA}>
              <h2 className="mb-3 text-sm text-neutral-400">{lista.format([...(o.suplentes.length ? ["Banquillo"] : []), ...(o.entrenador ? [o.suplentes.length ? "entrenador" : "Entrenador"] : [])])}</h2>
              <ul className="grid grid-cols-5 gap-1">
                {banquillo.map((j) => <li key={j.id}><Ficha j={j} cifra={cifra} sigla={SIGLAS[j.posicion]} alPulsar={() => setAbierto(j)} /></li>)}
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
                          {motivo(j) ? <Etiqueta tono="cuidado">{motivo(j)}</Etiqueta> : j.titular === null
                            ? <span className="text-neutral-400">{probableDe(j)!.que} {porciento(probableDe(j)!.prob)}</span>
                            : <span className={colorTitular(j.titular)}>{j.supuesto && "~"}{porciento(j.titular)}</span>}
                          <span className="w-14 text-right">{cifraDe(j, cifra)} pts</span>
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
