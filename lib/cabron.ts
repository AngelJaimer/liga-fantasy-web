import type { DatosLiga, Equipo, JugadorLiga } from "../worker/src/laliga";
import { blindajesLibres, robableEn } from "./blindajes.ts";
import type { Alineaciones, Partidos } from "./inteligencia";
import { NO_JUEGA, evaluarRobo, margen, type Proyecciones } from "./robos.ts";

/**
 * Cómo dejar cojo a un rival: a quién quitarle para que no le salga un once legal (LaLiga le
 * anula la jornada entera) o para que tenga que alinear a alguien que no va a jugar.
 */

export const LINEAS = ["Portero", "Defensa", "Centrocampista", "Delantero"] as const;
type Cuenta = [number, number, number, number];

/** Defensas, medios y delanteros. Las listas son las de la API de LaLiga (`/teams/lineup/formations`). */
const NORMALES = [[5, 4, 1], [5, 3, 2], [4, 5, 1], [4, 4, 2], [4, 3, 3], [3, 5, 2], [3, 4, 3]];
/** Solo en las ligas premium que las tengan activadas. */
const PREMIUM = [[5, 2, 3], [4, 6, 0], [4, 2, 4], [3, 6, 1], [3, 3, 4]];
export const formaciones = (mas: boolean) => (mas ? [...NORMALES, ...PREMIUM] : NORMALES);

const ONCE = 11;
const HORA_MS = 3_600_000;
const CIERRE_MS = 24 * HORA_MS;
/** Más robos seguidos ya no es un plan. */
const MAX_ROBOS = 3;
/** Con menos probabilidad de ser titular, ocupa sitio pero no se cuenta con él. */
const NO_SUELE = 0.25;
/** Al que aún no se ha abierto le pueden subir la cláusula: solo si es claramente más barato. */
const PENALIZA_CERRADO = 1.25;
/** Un golpe menor solo se enseña si cuesta bastante menos que dejarlo a cero. */
const MUCHO_MENOS = 0.6;

/** A cuántos podría alinear como mucho con esos jugadores por línea. */
export function alineables(n: Cuenta, mas: boolean): number {
  return Math.max(...formaciones(mas).map((f) => [1, ...f].reduce((s, hace, i) => s + Math.min(hace, n[i]), 0)));
}

export type Victima = {
  jugador: JugadorLiga;
  pagaras: number;
  /** Desde cuándo se le puede quitar; 0 si ya. */
  abre: number;
  /** Lo que se ganaría al revenderlo en 14 días; null si no se sabe. */
  margen: number | null;
};

export type Golpe = {
  /** `anula`: sin once legal, cero puntos. `cojo`: jugaría con menos de once útiles. */
  tipo: "anula" | "cojo";
  quitar: Victima[];
  precio: number;
  /** Suma de los márgenes; null si falta alguno. */
  margen: number | null;
  /** Con cuántos contaría después: alineables si `anula`, que vayan a jugar si `cojo`. */
  quedan: number;
};

export type Objetivo = {
  equipo: Equipo;
  /** Sus puntos menos los tuyos: positivo si va por delante. */
  ventaja: number;
  /** Lo que suele sumar por jornada; null si no se sabe. */
  porJornada: number | null;
  /** Por línea: los que tiene y los que se espera que jueguen. */
  tiene: Cuenta;
  juegan: Cuenta;
  /** Alineables que se espera que jueguen, sin quitarle a nadie. */
  utiles: number;
  /** Ya no llega a once legal: si no ficha, no puntúa. */
  yaSinOnce: boolean;
  blindajes: number | null;
  golpes: Golpe[];
};

export type Cabron = {
  jornada: number;
  /** Desde entonces no se pueden pagar cláusulas hasta la jornada. */
  cierre: number;
  cerradas: boolean;
  mas: boolean;
  objetivos: Objetivo[];
  /** A los que hoy no se les puede hacer nada con pocos robos. */
  aSalvo: Equipo[];
};

const contar = (js: JugadorLiga[]): Cuenta => LINEAS.map((l) => js.filter((j) => j.posicion === l).length) as Cuenta;
const resta = (a: Cuenta, b: Cuenta): Cuenta => a.map((n, i) => Math.max(0, n - b[i])) as Cuenta;

/** Todas las formas de repartir hasta MAX_ROBOS entre las cuatro líneas. */
const REPARTOS: Cuenta[] = [];
for (let a = 0; a <= MAX_ROBOS; a++) for (let b = 0; a + b <= MAX_ROBOS; b++) for (let c = 0; a + b + c <= MAX_ROBOS; c++) for (let d = 0; a + b + c + d <= MAX_ROBOS; d++) if (a + b + c + d) REPARTOS.push([a, b, c, d]);

/** El más barato y, si es otro, el que menos robos pide. */
function mejores(golpes: Golpe[]): Golpe[] {
  if (!golpes.length) return [];
  const barato = [...golpes].sort((a, b) => a.precio - b.precio || a.quitar.length - b.quitar.length)[0];
  const corto = [...golpes].sort((a, b) => a.quitar.length - b.quitar.length || a.precio - b.precio)[0];
  return corto.quitar.length < barato.quitar.length ? [barato, corto] : [barato];
}

export function planearCabronada(p: {
  datos: DatosLiga;
  miEquipo: string;
  proy: Proyecciones | null;
  partidos: Partidos | null;
  alineaciones: Alineaciones | null;
  ahora: number;
}): Cabron | null {
  const { datos, miEquipo, ahora } = p;
  const fechas = [datos.semana?.empieza, ...Object.values(p.partidos?.inicios ?? {})].map((x) => Date.parse(x ?? ""));
  const proximas = fechas.filter((t) => t > ahora);
  if (!proximas.length) return null;
  const jornada = Math.min(...proximas);
  const cierre = jornada - CIERRE_MS;
  // Sin el dato exacto, se supone que una liga premium las tiene: así no se promete un cero que no sería.
  const mas = datos.masFormaciones ?? datos.blindajes?.horas !== 24;
  const semana = { numero: 0, enJuego: false, cierra: null, ...datos.semana, empieza: new Date(jornada).toISOString() };
  const jugadas = Object.values(p.partidos?.inicios ?? {}).filter((f) => Date.parse(f) <= ahora).length;
  const mios = datos.equipos.find((e) => e.id === miEquipo)?.puntos ?? 0;
  const base = { jornada, cierre, cerradas: ahora >= cierre, mas };

  const juega = (j: JugadorLiga) =>
    !NO_JUEGA.includes(j.estado ?? "") && (p.alineaciones?.jugadores[j.id] ?? 1) >= NO_SUELE;

  const objetivos = datos.equipos.filter((e) => e.id !== miEquipo).map((equipo): Objetivo => {
    const suyos = datos.jugadores.filter((j) => j.equipoId === equipo.id);
    const tiene = contar(suyos);
    const juegan = contar(suyos.filter(juega));
    const utiles = alineables(juegan, mas);
    const yaSinOnce = alineables(tiene, mas) < ONCE;
    const robables = suyos.flatMap((jugador): Victima[] => {
      const abre = robableEn(jugador, semana, ahora);
      const robo = evaluarRobo(jugador, p.proy, ahora);
      return robo && abre < cierre && ahora < cierre ? [{ jugador, pagaras: robo.pagaras, abre, margen: robo.proyeccion && margen(robo) }] : [];
    }).sort((a, b) => a.pagaras * (a.abre ? PENALIZA_CERRADO : 1) - b.pagaras * (b.abre ? PENALIZA_CERRADO : 1));

    const golpe = (tipo: Golpe["tipo"], reparto: Cuenta): Golpe | null => {
      // Para que le falte alguien que juegue, hay que quitarle a uno de los que juegan.
      const de = robables.filter((v) => tipo === "anula" || juega(v.jugador));
      const quitar = LINEAS.flatMap((l, i) => de.filter((v) => v.jugador.posicion === l).slice(0, reparto[i]));
      if (quitar.length < reparto.reduce((s, n) => s + n, 0)) return null;
      const quedan = alineables(resta(tipo === "anula" ? tiene : juegan, reparto), mas);
      if (tipo === "anula" ? quedan >= ONCE : quedan >= Math.min(ONCE, utiles)) return null;
      const margenes = quitar.map((v) => v.margen);
      return {
        tipo, quitar, quedan,
        precio: quitar.reduce((s, v) => s + v.pagaras, 0),
        margen: margenes.includes(null) ? null : margenes.reduce<number>((s, m) => s + m!, 0),
      };
    };
    const todos = (tipo: Golpe["tipo"]) => REPARTOS.map((r) => golpe(tipo, r)).filter((g) => g !== null);
    const anulan = yaSinOnce ? [] : mejores(todos("anula"));
    const tope = Math.min(...anulan.map((g) => g.precio)) * MUCHO_MENOS;
    const cojos = yaSinOnce ? [] : mejores(todos("cojo")).slice(0, 1).filter((g) => g.precio < tope);
    return {
      equipo, tiene, juegan, utiles, yaSinOnce,
      ventaja: (equipo.puntos ?? 0) - mios,
      porJornada: equipo.puntos !== null && jugadas ? equipo.puntos / jugadas : null,
      blindajes: blindajesLibres(datos, equipo.id),
      golpes: [...anulan, ...cojos],
    };
  });
  const interesa = (o: Objetivo) => o.golpes.length > 0 || o.yaSinOnce;
  // Primero los que van por delante, del más cercano al más lejano; luego los que vienen detrás.
  const cerca = (o: Objetivo) => (o.ventaja >= 0 ? o.ventaja : 2 * -o.ventaja);
  return {
    ...base,
    objetivos: objetivos.filter(interesa).sort((a, b) => cerca(a) - cerca(b)),
    aSalvo: objetivos.filter((o) => !interesa(o)).map((o) => o.equipo),
  };
}
