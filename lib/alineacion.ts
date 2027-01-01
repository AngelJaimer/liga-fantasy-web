import type { DatosLiga, Entrenador } from "../worker/src/laliga";
import { LINEAS, formaciones } from "./cabron.ts";
import type { FicheroAlineaciones, Partido, Partidos } from "./inteligencia";
import { prever } from "./puntos.ts";
import { NO_JUEGA } from "./robos.ts";

/**
 * El once que más puntos se espera que haga. En las ligas premium el capitán puntúa doble, un suplente
 * por posición entra si un titular de su línea no juega, y el entrenador suma 5 si gana y 2 si empata.
 */

const ENTRENADOR = "Entrenador";
const POR_GANAR = 5;
const POR_EMPATAR = 2;
/** El 80 % de las veces el total cae dentro. */
const AMPLITUD = 1.28;
/** Puntos que tiene que ganar el total para sentar a quien suma más y arriesgar con una duda. */
const COMPENSA_ARRIESGAR = 0.5;
/** De cada línea se prueban todas las combinaciones de los mejores: más abajo nadie entra. */
const MAX_POR_LINEA = 9;
/** Lo que falta para el partido cuando se publican los onces. */
const ONCES_ANTES = 3_600_000;
/** Una jornada dura unos tres días: después, sin puntos es que no jugó. */
const DURA_MS = 3 * 86_400_000;

export type Previsto = {
  id: string;
  nombre: string;
  posicion: string;
  club: string | null;
  estado: string | null;
  /** Los que se espera que sume, contando con que quizá no juegue. */
  puntos: number;
  /** Su media por jornada esta temporada, la misma que da LaLiga; null si aún no ha puntuado. */
  promedio: number | null;
  /** null en los entrenadores y si no hay nada que estimar. */
  siTitular: number | null;
  /** De salir de inicio (0-1); null en los entrenadores. */
  titular: number | null;
  supuesto: boolean;
  juega: number;
  varianza: number;
  partido: Partido | null;
  /** Ya jugó, por adelantado, su partido de esa jornada. */
  hecho: boolean;
};

export type Once = {
  /** Defensas, medios y delanteros. */
  formacion: number[];
  /** Portero, defensas, medios y delanteros. */
  lineas: Previsto[][];
  suplentes: Previsto[];
  capitan: Previsto | null;
  entrenador: Previsto | null;
  total: number;
  bajo: number;
  alto: number;
  /** Puestos sin nadie: con alguno, LaLiga anula la jornada. */
  huecos: number;
};

export type Funciones = NonNullable<DatosLiga["funciones"]>;

export type Sugerencia = {
  jornada: number;
  empieza: number;
  funciones: Funciones;
  /** Una por formación, la mejor delante. */
  opciones: Once[];
  plantilla: Previsto[];
};

/** La próxima jornada que aún no ha empezado. */
export function jornadaProxima(partidos: Pick<Partidos, "inicios"> | null, ahora: number): { jornada: number; empieza: number } | null {
  const futuras = Object.entries(partidos?.inicios ?? {})
    .map(([n, f]) => ({ jornada: Number(n), empieza: Date.parse(f) }))
    .filter((j) => j.empieza > ahora)
    .sort((a, b) => a.empieza - b.empieza);
  return futuras[0] ?? null;
}

/** Si aún no se han leído, se supone lo que suele llevar cada tipo de liga. */
export function funcionesDe(datos: Pick<DatosLiga, "funciones" | "masFormaciones" | "blindajes">): Funciones {
  const premium = datos.blindajes?.horas === 48;
  return datos.funciones ?? { capitan: premium, banquillo: premium, entrenador: premium, formaciones: datos.masFormaciones ?? premium };
}

const VACIO = { puntos: 0, siTitular: null, titular: 0, supuesto: false, juega: 0, varianza: 0, partido: null, hecho: false };

function promedioDe(id: string, partidos: Partidos): number | null {
  const hechos = (partidos.historial?.[id]?.puntos ?? []).filter((p) => p !== null);
  return hechos.length ? hechos.reduce((a, b) => a + b, 0) / hechos.length : null;
}

function preverJugador(
  j: { id: string; nombre: string; posicion: string | null; club: string | null; estado: string | null },
  jornada: number,
  partidos: Partidos,
  onces: FicheroAlineaciones | null,
  ahora: number
): Previsto {
  const posicion = j.posicion ?? "";
  const quien = { id: j.id, nombre: j.nombre, posicion, club: j.club, estado: j.estado, promedio: promedioDe(j.id, partidos) };
  const yaHechos = partidos.historial?.[j.id]?.puntos[jornada - 1] ?? null;
  if (yaHechos !== null) return { ...quien, ...VACIO, puntos: yaHechos, siTitular: yaHechos, titular: 1, juega: 1, hecho: true };
  const club = partidos.jugadores[j.id]?.club;
  const partido = partidos.clubes[club ?? ""]?.proximos.find((p) => p.jornada === jornada) ?? null;
  if (!partido || NO_JUEGA.includes(j.estado ?? "")) return { ...quien, ...VACIO, partido };
  const leido = onces?.clubes[club!];
  const publicada = leido?.jornada === jornada ? (leido.jugadores[j.id] ?? null) : null;
  return { ...quien, ...VACIO, ...prever(j.id, posicion, publicada, partidos, partido, ahora), partido };
}

const opcionesDe = (p: Partido) => ({ gana: p.gana ?? 0.37, empata: p.empata ?? 0.26 });

/** Lo que puede sumar un entrenador, lo más probable delante. */
export function resultadosEntrenador(partido: Partido): { que: "Gana" | "Empata" | "Pierde"; puntos: number; prob: number }[] {
  const { gana, empata } = opcionesDe(partido);
  return [
    { que: "Gana" as const, puntos: POR_GANAR, prob: gana },
    { que: "Empata" as const, puntos: POR_EMPATAR, prob: empata },
    { que: "Pierde" as const, puntos: 0, prob: Math.max(0, 1 - gana - empata) },
  ].sort((a, b) => b.prob - a.prob);
}

function preverEntrenador(e: Entrenador, jornada: number, partidos: Partidos): Previsto {
  const quien = { id: e.id, nombre: e.nombre, posicion: ENTRENADOR, club: e.club, estado: null, promedio: promedioDe(e.id, partidos), ...VACIO, titular: null };
  const puntosDe = partidos.historial?.[e.id]?.puntos ?? [];
  const yaHechos = puntosDe[jornada - 1] ?? null;
  if (yaHechos !== null) return { ...quien, puntos: yaHechos, juega: 1, hecho: true };
  const club = Object.values(partidos.clubes).find((c) => c.nombre === e.club);
  const partido = club?.proximos.find((p) => p.jornada === jornada) ?? null;
  if (!partido) return quien;
  const { gana, empata } = opcionesDe(partido);
  const puntos = gana * POR_GANAR + empata * POR_EMPATAR;
  return { ...quien, puntos, juega: 1, varianza: gana * POR_GANAR ** 2 + empata * POR_EMPATAR ** 2 - puntos ** 2, partido };
}

/** Todas las formas de elegir `n`. */
function* combinaciones<T>(xs: T[], n: number, desde = 0): Generator<T[]> {
  if (n === 0) yield [];
  else for (let i = desde; i <= xs.length - n; i++) for (const resto of combinaciones(xs, n - 1, i + 1)) yield [xs[i], ...resto];
}

type Linea = { titulares: Previsto[]; suplente: Previsto | null; valor: number };
const masPuntos = (a: Previsto, b: Previsto) => b.puntos - a.puntos;

/**
 * Los `n` mejores de una línea. Con banquillo no son siempre los que más suman: puede compensar arriesgar
 * con una duda buena si el suplente que la cubriría también lo es. Por unas décimas, no.
 */
function mejorLinea(jugadores: Previsto[], n: number, f: Funciones, conCapitan: boolean): Linea {
  const posibles = [...jugadores].sort(masPuntos).slice(0, MAX_POR_LINEA);
  let normal: Linea | null = null;
  let mejor: Linea | null = null;
  for (const titulares of combinaciones(posibles, Math.min(n, posibles.length))) {
    // Van en orden: el primero que no es titular es el que más puntos tiene de los que quedan.
    const suplente = (f.banquillo && posibles.find((j) => !titulares.includes(j))) || null;
    const entra = 1 - titulares.reduce((p, j) => p * j.juega, 1);
    const valor =
      titulares.reduce((s, j) => s + j.puntos, 0) +
      (suplente ? entra * suplente.puntos : 0) +
      (conCapitan ? Math.max(0, ...titulares.map((j) => j.puntos)) : 0);
    const linea = { titulares, suplente, valor };
    // La primera combinación es la de los que más suman.
    normal ??= linea;
    if (!mejor || valor > mejor.valor) mejor = linea;
  }
  return mejor!.valor > normal!.valor + COMPENSA_ARRIESGAR ? mejor! : normal!;
}

function mejorOnce(porLinea: Previsto[][], formacion: number[], f: Funciones, entrenador: Previsto | null): Once {
  const plazas = [1, ...formacion];
  const sin = porLinea.map((js, i) => mejorLinea(js, plazas[i], f, false));
  let lineas = sin;
  if (f.capitan) {
    const con = porLinea.map((js, i) => mejorLinea(js, plazas[i], f, true));
    // En qué línea compensa que esté el capitán.
    const mejora = con.map((c, i) => c.valor - sin[i].valor);
    const i = mejora.indexOf(Math.max(...mejora));
    lineas = sin.map((l, k) => (k === i ? con[i] : l));
  }
  const once = lineas.flatMap((l) => l.titulares);
  const capitan = (f.capitan && [...once].sort(masPuntos)[0]) || null;
  const total = lineas.reduce((s, l) => s + l.valor, 0) + (entrenador?.puntos ?? 0);
  const varianza = once.reduce((s, j) => s + j.varianza * (j === capitan ? 4 : 1), 0) + (entrenador?.varianza ?? 0);
  const margen = AMPLITUD * Math.sqrt(varianza);
  return {
    formacion,
    lineas: lineas.map((l) => l.titulares),
    suplentes: lineas.flatMap((l) => l.suplente ?? []),
    capitan,
    entrenador,
    total,
    bajo: Math.max(0, total - margen),
    alto: total + margen,
    huecos: plazas.reduce((s, n, i) => s + n - lineas[i].titulares.length, 0),
  };
}

export function sugerirOnce(
  datos: Pick<DatosLiga, "jugadores" | "entrenadores" | "funciones" | "masFormaciones" | "blindajes">,
  equipoId: string,
  partidos: Partidos | null,
  onces: FicheroAlineaciones | null,
  ahora: number
): Sugerencia | null {
  const proxima = jornadaProxima(partidos, ahora);
  // Lo publicado antes de contar los minutos no basta para estimar.
  if (!proxima || !partidos?.titulares) return null;
  const funciones = funcionesDe(datos);
  const jugadores = datos.jugadores
    .filter((j) => j.equipoId === equipoId)
    .map((j) => preverJugador(j, proxima.jornada, partidos, onces, ahora));
  if (!jugadores.length) return null;
  const entrenadores = (datos.entrenadores ?? [])
    .filter((e) => e.equipoId === equipoId)
    .map((e) => preverEntrenador(e, proxima.jornada, partidos))
    .sort(masPuntos);
  const entrenador = (funciones.entrenador && entrenadores[0]) || null;
  const porLinea = LINEAS.map((l) => jugadores.filter((j) => j.posicion === l));
  const opciones = formaciones(funciones.formaciones).map((f) => mejorOnce(porLinea, f, funciones, entrenador));
  const menosHuecos = Math.min(...opciones.map((o) => o.huecos));
  return {
    ...proxima,
    funciones,
    opciones: opciones.filter((o) => o.huecos === menosHuecos).sort((a, b) => b.total - a.total),
    plantilla: [...jugadores, ...(funciones.entrenador ? entrenadores : [])],
  };
}

// ---------- Estimado y real ----------

/** Lo estimado justo antes de empezar una jornada, para compararlo después con lo que pasó. */
export type Estimacion = {
  jornada: number;
  /** Cuándo se calculó. */
  en: number;
  equipos: Record<
    string,
    {
      formacion: number[];
      /** Portero, defensas, medios y delanteros. */
      lineas: string[][];
      /** El de cada línea. */
      suplentes: (string | null)[];
      capitan: string | null;
      entrenador: string | null;
      total: number;
      bajo: number;
      alto: number;
    }
  >;
  /** De toda la liga: puntos esperados y probabilidad de ser titular; null en los entrenadores. */
  jugadores: Record<string, [puntos: number, titular: number | null]>;
};

const redondear = (n: number) => Math.round(n * 100) / 100;

/** La de todos los equipos; null si no se puede estimar. */
export function estimarJornada(
  datos: Parameters<typeof sugerirOnce>[0] & Pick<DatosLiga, "equipos">,
  partidos: Partidos,
  onces: FicheroAlineaciones | null,
  ahora: number
): Estimacion | null {
  const proxima = jornadaProxima(partidos, ahora);
  if (!proxima) return null;
  const e: Estimacion = { jornada: proxima.jornada, en: ahora, equipos: {}, jugadores: {} };
  for (const { id } of datos.equipos) {
    const s = sugerirOnce(datos, id, partidos, onces, ahora);
    if (!s) continue;
    const o = s.opciones[0];
    e.equipos[id] = {
      formacion: o.formacion,
      lineas: o.lineas.map((l) => l.map((j) => j.id)),
      suplentes: LINEAS.map((l) => o.suplentes.find((j) => j.posicion === l)?.id ?? null),
      capitan: o.capitan?.id ?? null,
      entrenador: o.entrenador?.id ?? null,
      total: redondear(o.total), bajo: redondear(o.bajo), alto: redondear(o.alto),
    };
    for (const j of s.plantilla) e.jugadores[j.id] = [redondear(j.puntos), j.titular === null ? null : redondear(j.titular)];
  }
  return Object.keys(e.equipos).length ? e : null;
}

export type Resultado = {
  puntos: number;
  /** Del once y el entrenador, los que aún no tienen puntos. */
  faltan: number;
  /** id del titular que no jugó → id del suplente que entró. */
  entraron: Record<string, string>;
};

/** Lo que habría sumado ese once con los puntos reales. */
export function resultadoReal(e: Estimacion, equipoId: string, partidos: Partidos): Resultado | null {
  const equipo = e.equipos[equipoId];
  const inicio = Date.parse(partidos.inicios?.[e.jornada] ?? "");
  if (!equipo || !(inicio <= Date.parse(partidos.actualizadoEn))) return null;
  const acabada = Date.parse(partidos.actualizadoEn) > inicio + DURA_MS;
  const puntosDe = (id: string) => partidos.historial?.[id]?.puntos[e.jornada - 1] ?? null;
  const jugo = (id: string) => puntosDe(id) !== null && partidos.historial?.[id]?.minutos?.[e.jornada - 1] !== 0;
  const r: Resultado = { puntos: 0, faltan: 0, entraron: {} };
  equipo.lineas.forEach((linea, i) => {
    // Solo hay uno por línea: entra por el primero que falte.
    let suplente = equipo.suplentes[i];
    for (const id of linea) {
      const puntos = puntosDe(id);
      const pendiente = puntos === null && !acabada;
      if (pendiente) r.faltan++;
      r.puntos += (puntos ?? 0) * (id === equipo.capitan ? 2 : 1);
      if (pendiente || jugo(id) || !suplente || !jugo(suplente)) continue;
      r.entraron[id] = suplente;
      r.puntos += puntosDe(suplente)!;
      suplente = null;
    }
  });
  if (equipo.entrenador) {
    const puntos = puntosDe(equipo.entrenador);
    if (puntos === null && !acabada) r.faltan++;
    r.puntos += puntos ?? 0;
  }
  return r;
}

export type PrimerPartido = {
  /** [local, visitante]; más de uno si empiezan a la vez. */
  partidos: [string, string][];
  /** Cuándo se publican los onces. */
  oficiales: number;
  once: { jugador: Previsto; /** El mejor que queda en su posición. */ recambio: Previsto | null }[];
  /** Del banquillo o de fuera, si pueden jugar. */
  otros: Previsto[];
};

const abre = (p: Partido, { jornada, empieza }: { jornada: number; empieza: number }) => p.jornada === jornada && Date.parse(p.fecha) === empieza;

/** Los clubes del primer partido, o de los primeros si empiezan a la vez. */
export const clubesQueAbren = (partidos: Partidos, proxima: { jornada: number; empieza: number }): string[] =>
  Object.entries(partidos.clubes).flatMap(([id, c]) => (c.proximos.some((p) => abre(p, proxima)) ? [id] : []));

/** Con qué se abre la jornada: el único once oficial que se sabe antes de que empiece. */
export function primerPartido(s: Sugerencia, o: Once, partidos: Partidos): PrimerPartido | null {
  const esPrimero = (p: Partido | null) => p !== null && abre(p, s);
  const locales = Object.values(partidos.clubes).flatMap((c) => {
    const p = c.proximos.find((x) => x.casa && esPrimero(x));
    return p ? [[c.nombre, p.rival] as [string, string]] : [];
  });
  if (!locales.length) return null;
  const once = o.lineas.flat();
  const resto = s.plantilla.filter((j) => !once.includes(j) && j.titular !== null && j.puntos > 0).sort(masPuntos);
  return {
    partidos: locales,
    oficiales: s.empieza - ONCES_ANTES,
    once: once.filter((j) => esPrimero(j.partido) && j.puntos > 0).map((jugador) => ({ jugador, recambio: resto.find((j) => j.posicion === jugador.posicion) ?? null })),
    otros: resto.filter((j) => esPrimero(j.partido)),
  };
}

/** Cuánto se desvía de media en cada jugador, contando solo a los que ya tienen puntos. */
export function desvioPorJugador(e: Estimacion, partidos: Partidos): { jugadores: number; desvio: number; sesgo: number } | null {
  const fallos = Object.entries(e.jugadores).flatMap(([id, [puntos]]) => {
    const real = partidos.historial?.[id]?.puntos[e.jornada - 1] ?? null;
    return real === null ? [] : [puntos - real];
  });
  if (!fallos.length) return null;
  const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return { jugadores: fallos.length, desvio: media(fallos.map(Math.abs)), sesgo: media(fallos) };
}

/** Lo que manda el Worker en /alineaciones. */
export type Estimaciones = {
  estimaciones: Estimacion[];
  /** Jornada → equipo → puntos que sumó de verdad. */
  reales: Record<string, Record<string, number>>;
};
