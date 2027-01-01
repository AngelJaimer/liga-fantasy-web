import type { Partido, Partidos } from "./inteligencia";

/**
 * Cuántos puntos hará un jugador en su próximo partido.
 *
 * Elegido con las jornadas 8 a 17 de la 26/27 (2.110 titulares), prediciendo cada una solo con las
 * anteriores: error cuadrático 15,1, frente a 17,9 de la fórmula anterior, que mezclaba los partidos
 * de titular con los de suplente y se quedaba un punto corta. En 2.400 onces simulados estimaba 78,6
 * puntos y salieron 77,8; el 80 % cayó dentro del margen.
 */

/** Con menos minutos se cuenta como salido del banquillo. */
const MIN_TITULAR = 46;
/** Partidos medios de su posición que se suman, para no fiarse de dos buenos. */
const PARTIDOS_MEDIOS = 6;
/** Puntos que da o quita el rival: 4 × ln(1,2) = +0,7 si es un 20 % más favorable. */
const PESO_RIVAL = 4;
/** Lo que hace, de media, quien sale desde el banquillo. */
const DE_SUPLENTE: Record<string, number> = { Portero: 2, Defensa: 1.9, Centrocampista: 2.2, Delantero: 2.4 };
/** Probabilidad de ser titular según cuántas veces lo fue en las 5 últimas jornadas. */
const TITULAR_SEGUN = [0.05, 0.26, 0.4, 0.59, 0.72, 0.84];
/** Probabilidad de salir si no es titular, según en cuántas de las 5 últimas jugó algo. */
const SALE_SEGUN = [0.04, 0.22, 0.33, 0.52, 0.52, 0.52];

/** Si sale de inicio; null si faltan datos. */
export function puntosSiTitular(id: string, posicion: string | null, partidos: Partidos | null, rival: Partido): number | null {
  const base = partidos?.titulares?.[posicion ?? ""];
  if (base === undefined) return null;
  const h = partidos!.historial?.[id];
  const deTitular = (h?.puntos ?? []).filter((p, i): p is number => p !== null && (h!.minutos?.[i] ?? 0) >= MIN_TITULAR);
  const media = (deTitular.reduce((a, b) => a + b, 0) + PARTIDOS_MEDIOS * base) / (deTitular.length + PARTIDOS_MEDIOS);
  const favor = posicion === "Portero" || posicion === "Defensa" ? rival.defensa : rival.ataque;
  return Math.max(0, media + PESO_RIVAL * Math.log(favor));
}

/** Titularidades y partidos con minutos en las 5 últimas jornadas empezadas. */
function ultimasCinco(id: string, partidos: Partidos, ahora: number) {
  const minutos = partidos.historial?.[id]?.minutos ?? [];
  const jornadas = Object.entries(partidos.inicios ?? {})
    .filter(([, f]) => Date.parse(f) <= Math.min(ahora, Date.parse(partidos.actualizadoEn)))
    .map(([n]) => Number(n))
    .sort((a, b) => a - b)
    .slice(-5);
  return {
    titular: jornadas.filter((n) => (minutos[n - 1] ?? 0) >= MIN_TITULAR).length,
    jugo: jornadas.filter((n) => (minutos[n - 1] ?? 0) > 0).length,
  };
}

export type Prevision = {
  /** Contando con que quizá no sea titular o no juegue. */
  puntos: number;
  siTitular: number;
  titular: number;
  /** La probabilidad no está publicada: sale de sus últimas 5 jornadas. */
  supuesto: boolean;
  /** De que juegue algo. */
  juega: number;
  varianza: number;
};

/** `publicada`: la probabilidad de ser titular, si se conoce. */
export function prever(
  id: string,
  posicion: string,
  publicada: number | null,
  partidos: Partidos,
  rival: Partido,
  ahora: number
): Prevision | null {
  const siTitular = puntosSiTitular(id, posicion, partidos, rival);
  if (siTitular === null) return null;
  const ultimas = ultimasCinco(id, partidos, ahora);
  const titular = publicada ?? TITULAR_SEGUN[ultimas.titular];
  const sale = (1 - titular) * SALE_SEGUN[ultimas.jugo];
  const suplente = DE_SUPLENTE[posicion] ?? 2;
  const puntos = titular * siTitular + sale * suplente;
  // Los que más puntúan son también los más irregulares.
  const desviacion = 2.6 + 0.27 * siTitular;
  const varianza = titular * (desviacion ** 2 + siTitular ** 2) + sale * (4 + suplente ** 2) - puntos ** 2;
  return { puntos, siTitular, titular, supuesto: publicada === null, juega: titular + sale, varianza };
}
