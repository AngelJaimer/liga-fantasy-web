import type { DatosLiga, JugadorLiga, Semana } from "../worker/src/laliga";
import type { Rapidez } from "../worker/src/saldos";
import { quienPuedePagar, type Pagadores } from "./pagadores.ts";
import { abreEn, evaluarRobo, margen, ventanaCerradaHasta, type Proyecciones, type Robo } from "./robos.ts";

const HORA_MS = 3_600_000;
/** Por menos no merece la pena gastar un blindaje. */
const PERDIDA_MINIMA = 100_000;
/** Las cláusulas dejan de poder pagarse este tiempo antes de cada jornada. */
const CIERRE_MS = 24 * HORA_MS;
/** Por jornada; vuelven al cerrarse, de madrugada, poco antes de los premios. */
export const MAX_BLINDAJES = 2;

/** Cuándo se lo pueden llevar; 0 si ya se puede. En las 24 h antes de una jornada no se puede. */
export function robableEn(j: JugadorLiga, semana: Semana | null, ahora: number): number {
  const abre = abreEn(j, ahora);
  return ventanaCerradaHasta(semana, abre || ahora) ?? abre;
}

/** Los que le quedan a un equipo esta jornada; null si no se sabe. */
export function blindajesLibres(datos: DatosLiga, equipoId: string): number | null {
  return datos.blindajes ? Math.max(0, MAX_BLINDAJES - (datos.blindajes.usados[equipoId] ?? 0)) : null;
}

export type EnPeligro = {
  robo: Robo;
  /** Cuándo se lo pueden llevar; 0 si ya. */
  desde: number;
  /** Lo que ganaría en 14 días quien pague la cláusula. */
  perdida: number;
  pagadores: Pagadores | null;
};

/**
 * Jugadores de un equipo que a un rival le saldría rentable llevarse y podría pagar, el que más
 * se perdería delante. Si baja de valor, que paguen la cláusula es buena noticia.
 */
export function enPeligro(datos: DatosLiga, equipoId: string, proy: Proyecciones | null, ahora: number, minimo = 0.5): EnPeligro[] {
  return datos.jugadores
    .filter((j) => j.equipoId === equipoId)
    .flatMap((j) => {
      const robo = evaluarRobo(j, proy, ahora);
      const p14 = robo?.proyeccion?.[14];
      if (!robo || p14 == null || p14 < j.valor || (evaluarRobo(j, proy)?.prob14 ?? 0) < minimo) return [];
      const perdida = margen(robo)!;
      const pagadores = quienPuedePagar(datos.saldos, robo.pagaras, equipoId);
      if (perdida < PERDIDA_MINIMA || (pagadores && pagadores.seguro.length + pagadores.quiza.length === 0)) return [];
      return [{ robo, desde: robableEn(j, datos.semana, ahora), perdida, pagadores }];
    })
    .sort((a, b) => b.perdida - a.perdida);
}

export type NivelDeRobo = "alto" | "bajo";

/**
 * Probabilidad de que se lleven a un jugador en la semana en que se le abre la cláusula, aunque
 * no sea negocio: también se roba para alinear. Sale de 365 cláusulas que se abrieron esta
 * temporada en una liga de nueve, y se comprobó con las que vinieron después.
 */
export function riesgoDeRobo(j: JugadorLiga, cambioDiario: number | null, ultimas: (number | null)[]): number | null {
  if (!j.clausula || !j.valor || cambioDiario === null || ultimas.length === 0) return null;
  const sobrecoste = Math.min(1, Math.log(Math.max(1, j.clausula / j.valor)));
  /** De 0 a 1: con 3 puntos de media ya interesa para alinear. */
  const juega = Math.min(1, Math.max(0, ultimas.reduce<number>((n, p) => n + (p ?? 0), 0) / ultimas.length / 3));
  const subida = Math.max(-3, Math.min(3, cambioDiario * 100));
  // Ser barato solo tienta si además juega.
  const x = -1.27 - 1.43 * sobrecoste + 0.41 * subida + juega * (0.9 - 0.29 * Math.log(Math.max(j.clausula, j.valor) / 1e7));
  return 1 / (1 + Math.exp(-x));
}

/** De los de riesgo alto se llevaron al 54 % en una semana; de los demás, al 16 %. */
export const nivelDeRiesgo = (p: number): NivelDeRobo => (p >= 0.35 ? "alto" : "bajo");

export type PlanBlindaje = {
  /** Cuándo ponerlo; 0 si ya. */
  cuando: number;
  /** Las cláusulas están cerradas: basta con hacerlo justo antes de `cuando`. */
  antes: boolean;
  /** Cuándo vuelve a poderse robar. */
  protegidoHasta: number;
  /** El blindaje acaba con las cláusulas cerradas, así que lo cubre hasta la jornada. */
  hastaJornada: boolean;
  /** Si no llega: desde cuándo sí llegaría. */
  esperar: number | null;
};

/**
 * No se puede blindar a quien sigue en sus 14 días de bloqueo, y el tiempo con las cláusulas
 * cerradas ya protege solo: lo mejor es que el blindaje acabe dentro de él.
 */
export function planBlindaje(
  j: JugadorLiga, semana: Semana | null, proximaJornada: number | null, horas: number, ahora: number
): PlanBlindaje {
  const desde = robableEn(j, semana, ahora);
  const antes = desde > (abreEn(j, ahora) || ahora);
  const fin = (desde || ahora) + horas * HORA_MS;
  const inicio = proximaJornada !== null && proximaJornada > (desde || ahora) ? proximaJornada : null;
  const cierre = inicio === null ? null : inicio - CIERRE_MS;
  const hastaJornada = inicio !== null && fin >= cierre! && fin <= inicio;
  return {
    cuando: desde,
    antes,
    protegidoHasta: hastaJornada ? inicio! : fin,
    hastaJornada,
    esperar: cierre !== null && fin < cierre ? cierre - horas * HORA_MS : null,
  };
}

/** Si suele robar nada más abrirse la cláusula. */
export const esRapido = (r: Rapidez | undefined) => !!r && r.enHora >= 3 && r.enHora / r.robos >= 0.2;
