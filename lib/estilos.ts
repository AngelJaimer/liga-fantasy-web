import { esRapido, type EnPeligro } from "./blindajes.ts";
import type { Plazo } from "./robos";
import type { DatosLiga } from "../worker/src/laliga";

/** Cuánto riesgo se quiere correr: cambia la deuda, a quién se ficha y cuándo se protege. */
export type Estilo = "prudente" | "equilibrado" | "agresivo";
/** «Cabrón» no cambia los consejos: enseña otros, para dejar a un rival sin puntuar. */
export type Modo = Estilo | "cabron";

export const ESTILOS: Record<Estilo, {
  nombre: string;
  explicacion: string;
  /** Deuda para pujar: ninguna, la que se cubre vendiendo a los suplentes, o toda la que deja LaLiga. */
  deuda: "nada" | "suplentes" | "toda";
  /** Desde qué probabilidad de que a un rival le salga rentable se protege a un jugador. */
  protege: number;
  /** Parte del valor que se cuenta cobrar al vender: la peor oferta de LaLiga es el 90 %. */
  cobro: number;
  /** Probabilidad mínima de ser titular para ficharlo. */
  titular: number;
  /** Hasta cuándo cuenta con tener a quien compra: de ahí sale la puja máxima. */
  plazo: Plazo;
}> = {
  prudente: {
    nombre: "Prudente", deuda: "nada", protege: 0.35, cobro: 0.9, titular: 0.6, plazo: "partido",
    explicacion: "Sin deuda. Ficha a titulares con partido asequible, puja solo lo que recuperarías antes de que jueguen, protege antes a los tuyos y cuenta con la peor oferta al vender.",
  },
  equilibrado: {
    nombre: "Equilibrado", deuda: "suplentes", protege: 0.5, cobro: 1, titular: 0.4, plazo: "7",
    explicacion: "Se endeuda solo hasta lo que podrías devolver vendiendo a tus suplentes, y puja a 7 días vista.",
  },
  agresivo: {
    nombre: "Agresivo", deuda: "toda", protege: 0.65, cobro: 1, titular: 0, plazo: "14",
    explicacion: "Puja a 14 días vista con tu saldo. Además usa toda la deuda para comprar a los que más van a subir y venderlos justo antes de la jornada.",
  },
};

export type Balance = {
  /** Lo que se podría ganar con toda la deuda de aquí a la última oferta antes de la jornada. */
  gana: number;
  /** Lo que se perdería si se llevan a los que quedarían sin proteger. */
  arriesga: number;
  expuestos: string[];
  /** Rivales a los que les llega y que suelen robar en la primera hora. */
  rapidos: string[];
  conviene: Estilo;
  porque: string;
};

/** Un rival que no roba al momento deja más margen: su amenaza cuenta la mitad. */
const PESO_LENTO = 0.5;
/** Por debajo es como si no hubiera nada. */
const RELEVANTE = 500_000;
/** Con menos ventaja, los cálculos no dan para jugársela. */
const VENTAJA_CLARA = 1.5;

/**
 * Compara lo que daría endeudarse con lo que se arriesga: en negativo no se pueden subir
 * cláusulas, así que quien no tenga blindaje queda a merced de los rivales con dinero.
 */
export function comparar(p: {
  datos: DatosLiga;
  /** Precio previsto y valor al venderlos, de los que vende LaLiga. */
  compras: { precio: number; meta: number }[];
  hueco: number;
  sinProteger: EnPeligro[];
  hayTiempo: boolean;
}): Balance {
  let queda = p.hueco;
  let gana = 0;
  for (const c of [...p.compras].filter((x) => x.meta > x.precio).sort((a, b) => b.meta / b.precio - a.meta / a.precio)) {
    if (c.precio > queda) continue;
    queda -= c.precio;
    gana += c.meta - c.precio;
  }
  const quienes = (e: EnPeligro) => [...(e.pagadores?.seguro ?? []), ...(e.pagadores?.quiza ?? [])];
  const rapido = (id: string) => esRapido(p.datos.rapidez?.[id]);
  const arriesga = p.sinProteger.reduce((n, e) => n + e.perdida * (quienes(e).some(rapido) ? 1 : PESO_LENTO), 0);
  const nombre = (id: string) => p.datos.equipos.find((e) => e.id === id)?.nombre ?? id;
  const base = {
    gana, arriesga,
    expuestos: p.sinProteger.map((e) => e.robo.jugador.nombre),
    rapidos: [...new Set(p.sinProteger.flatMap(quienes).filter(rapido))].map(nombre),
  };
  if (!p.hayTiempo) {
    return { ...base, gana: 0, conviene: "prudente", porque: "Ya no llegan ofertas a tiempo de vender lo que compres ahora antes de la jornada" };
  }
  if (gana < RELEVANTE) {
    return arriesga < RELEVANTE
      ? { ...base, conviene: "equilibrado", porque: "Ni hay compras a tu alcance que compensen ni nadie en peligro" }
      : { ...base, conviene: "prudente", porque: "No hay compras a tu alcance que compensen y podrían quitarte a alguien" };
  }
  if (gana <= arriesga) return { ...base, conviene: "prudente", porque: "Arriesgas más de lo que ganarías endeudándote" };
  return gana > arriesga * VENTAJA_CLARA
    ? { ...base, conviene: "agresivo", porque: "Lo que ganarías endeudándote supera con claridad lo que arriesgas" }
    : { ...base, conviene: "equilibrado", porque: "Ganarías algo endeudándote, pero no mucho más de lo que arriesgas" };
}
