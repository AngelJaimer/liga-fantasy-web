import type { Alineaciones, Partidos } from "./inteligencia";

/** Lo que cabe en una línea sobre cómo va un jugador y si jugará el próximo partido. */
export type Rendimiento = {
  /** Puntos de la temporada. */
  total: number | null;
  /** De la más antigua a la última; null si no jugó. */
  ultimas: { jornada: number; puntos: number | null }[];
  /** null si aún no se sabe. */
  amarillas: number | null;
  /** Con la próxima amarilla se pierde un partido: la sanción llega cada 5. */
  apercibido: boolean;
  /** Probabilidad (0-1) de salir de inicio; null si no se sabe, y sin poner si no toca enseñarla. */
  titular?: number | null;
  rival: string | null;
  /** Puntos de jornadas que aún no han llegado. */
  adelantados: Adelantado[];
};

/** Un partido adelantado de una jornada futura: los puntos ya están hechos y contarán entonces. */
export type Adelantado = { jornada: number; puntos: number; /** Cuándo empieza la jornada; null si no se sabe. */ fecha: number | null };

export function adelantadosDe(id: string, partidos: Pick<Partidos, "historial" | "inicios"> | null, ahora: number): Adelantado[] {
  const inicios = Object.entries(partidos?.inicios ?? {}).map(([n, f]) => [Number(n), Date.parse(f)] as const);
  if (!inicios.length) return [];
  const ultima = Math.max(0, ...inicios.filter(([, f]) => f <= ahora).map(([n]) => n));
  return (partidos?.historial?.[id]?.puntos ?? []).flatMap((puntos, i) =>
    puntos === null || i + 1 <= ultima ? [] : [{ jornada: i + 1, puntos, fecha: inicios.find(([n]) => n === i + 1)?.[1] ?? null }]
  );
}

const JORNADAS = 4;
const CICLO = 5;
/** Una jornada dura unos tres días: antes, que falten los puntos no significa que no jugara. */
const DURA_MS = 3 * 86_400_000;

/** El próximo de su club; null si no se sabe, como con los entrenadores. */
export function proximoPartido(id: string, partidos: Partidos | null, ahora: number): { fecha: number; rival: string } | null {
  const club = partidos?.jugadores[id]?.club;
  const p = club ? partidos!.clubes[club]?.proximos.find((x) => Date.parse(x.fecha) > ahora) : undefined;
  return p ? { fecha: Date.parse(p.fecha), rival: p.rival } : null;
}

/** `partidos` y `alineaciones` llegan por separado: lo que falte se queda sin enseñar. */
export function rendimientoDe(id: string, partidos: Partidos | null, alineaciones: Alineaciones | null, ahora: number): Rendimiento | null {
  const h = partidos?.historial?.[id];
  if (!partidos || !h) return null;
  const leido = Date.parse(partidos.actualizadoEn);
  const puntosEn = (n: number) => h.puntos[n - 1] ?? null;
  const ultimas = Object.entries(partidos.inicios ?? {})
    .map(([n, inicio]) => ({ jornada: Number(n), inicio: Date.parse(inicio) }))
    .filter(({ jornada, inicio }) => inicio + DURA_MS <= leido || (inicio <= leido && puntosEn(jornada) !== null))
    .sort((a, b) => a.inicio - b.inicio)
    .slice(-JORNADAS)
    .map(({ jornada }) => ({ jornada, puntos: puntosEn(jornada) }));
  const jugados = h.puntos.filter((p) => p !== null);
  // Los entrenadores solo están en el historial: ni alineación ni tarjetas.
  const j = partidos.jugadores[id];
  const amarillas = j?.amarillas ?? null;
  return {
    total: jugados.length ? jugados.reduce((a, b) => a + b, 0) : null,
    ultimas,
    amarillas,
    apercibido: amarillas !== null && amarillas % CICLO === CICLO - 1,
    ...(j && alineaciones && { titular: alineaciones.jugadores[id] ?? null }),
    rival: proximoPartido(id, partidos, ahora)?.rival ?? null,
    adelantados: adelantadosDe(id, partidos, ahora),
  };
}
