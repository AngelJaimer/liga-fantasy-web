import type { Equipo, PuntosJornada } from "./laliga.ts";

/** Importes de la hoja «Reglas» del Google Sheet de la liga. */
export const REGLAS = {
  entrada: 20,
  jornada: 2,
  mejorPuntuacion: 10,
  reto77: 5,
  puestos: [60, 30, 15, 6],
  jornadas: 38,
};

export type PremiosEquipo = {
  nombre: string;
  /** Jornadas ganadas. */
  jornadas: number[];
  eurJornadas: number;
  /** Jornada del reto de los 77 puntos, si lo ha ganado. */
  reto77: number | null;
  eurReto77: number;
  /** Jornadas en las que hizo la mejor puntuación de la liga. */
  mejorPuntuacion: number[];
  eurMejorPuntuacion: number;
  puestoFinal: number | null;
  eurPuestoFinal: number;
  total: number;
};

export type Premios = {
  equipos: PremiosEquipo[];
  ganadores: { jornada: number; puntos: number; nombres: string[] }[];
  /** Jornadas cerradas cuyo resultado no se ha podido leer. */
  faltan: number[];
  /** true cuando han acabado todas: hasta entonces la mejor puntuación es provisional. */
  terminada: boolean;
  /** false si las jornadas no suman lo mismo que la clasificación general. */
  cuadra: boolean;
};

/**
 * Mismas reglas que la hoja «Liga». En un empate cobran todos los empatados,
 * que es lo que supone el aviso 2 de la hoja «Reglas».
 */
export function calcularPremios(
  equipos: Equipo[],
  jornadas: Record<number, PuntosJornada[]>,
  cerradas: number
): Premios {
  const nombre = new Map(equipos.map((e) => [e.id, e.nombre]));
  const numeros = Array.from({ length: cerradas }, (_, i) => i + 1);
  const leidas = numeros.filter((n) => jornadas[n]);
  const maximo = (n: number) => Math.max(...jornadas[n].map((f) => f.puntos));
  const hicieron = (n: number, puntos: number) =>
    new Set(jornadas[n].filter((f) => f.puntos === puntos).map((f) => f.equipoId));

  const ganadores = leidas.map((n) => ({ jornada: n, puntos: maximo(n), ids: hicieron(n, maximo(n)) }));
  const record = Math.max(0, ...ganadores.map((g) => g.puntos));
  // «Primero en conseguir 77 puntos»: solo cuenta la primera jornada en que pasa.
  const jornada77 = leidas.find((n) => hicieron(n, 77).size > 0) ?? null;
  const del77 = jornada77 === null ? new Set<string>() : hicieron(jornada77, 77);
  const terminada = cerradas >= REGLAS.jornadas;
  const faltan = numeros.filter((n) => !jornadas[n]);

  const salida = equipos.map((e): PremiosEquipo => {
    const ganadas = ganadores.filter((g) => g.ids.has(e.id));
    const mejor = ganadas.filter((g) => g.puntos === record).map((g) => g.jornada);
    const puestoFinal = terminada ? e.posicion : null;
    const eur = {
      eurJornadas: ganadas.length * REGLAS.jornada,
      eurReto77: del77.has(e.id) ? REGLAS.reto77 : 0,
      eurMejorPuntuacion: mejor.length > 0 ? REGLAS.mejorPuntuacion : 0,
      eurPuestoFinal: puestoFinal === null ? 0 : (REGLAS.puestos[puestoFinal - 1] ?? 0),
    };
    return {
      nombre: e.nombre,
      jornadas: ganadas.map((g) => g.jornada),
      reto77: del77.has(e.id) ? jornada77 : null,
      mejorPuntuacion: mejor,
      puestoFinal,
      ...eur,
      total: eur.eurJornadas + eur.eurReto77 + eur.eurMejorPuntuacion + eur.eurPuestoFinal,
    };
  });

  const suma = (id: string) =>
    leidas.reduce((s, n) => s + (jornadas[n].find((f) => f.equipoId === id)?.puntos ?? 0), 0);

  return {
    equipos: salida.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre)),
    ganadores: ganadores.map((g) => ({
      jornada: g.jornada,
      puntos: g.puntos,
      nombres: [...g.ids].map((id) => nombre.get(id) ?? "(ya no está en la liga)"),
    })),
    faltan,
    terminada,
    cuadra: equipos.every((e) => e.puntos === null || e.puntos === suma(e.id)),
  };
}
