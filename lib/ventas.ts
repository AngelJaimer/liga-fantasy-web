import type { EnMercado, JugadorLiga, Oferta } from "../worker/src/laliga";

const DIA_MS = 86_400_000;
/** LaLiga ofrece cada día al azar entre un 10 % menos y un 10 % más del valor. Medido en 727 ventas reales. */
const MARGEN = 0.1;

/**
 * Desde qué parte del valor conviene aceptar hoy la oferta de LaLiga (1 = el valor), si se
 * puede esperar a `quedan` ofertas más y el valor cambia `alDia` cada día.
 */
export function umbralOferta(quedan: number, alDia = 0): number {
  let espera = 0;
  for (let k = 0; k < quedan; k++) {
    const corte = Math.min(1 + MARGEN, Math.max(1 - MARGEN, espera));
    const peor = (corte - (1 - MARGEN)) / (2 * MARGEN);
    espera = (1 + alDia) * (peor * corte + (1 - peor) * ((corte + 1 + MARGEN) / 2));
  }
  return espera;
}

/**
 * Cuándo se renueva el mercado de esta liga, que es cuando LaLiga cambia sus ofertas: cada
 * una tiene su hora. null si no hay a la venta nadie de LaLiga.
 */
export function proximaRenovacion(mercado: EnMercado[] | null, ahora: number): number | null {
  const cierres = (mercado ?? []).flatMap((m) => (m.deManager || !m.cierra ? [] : [Date.parse(m.cierra)])).filter((t) => t > ahora);
  return cierres.length ? Math.min(...cierres) : null;
}

/** La última renovación antes de `limite`; null si ya no queda ninguna. */
export const ultimaRenovacion = (proxima: number, limite: number): number | null =>
  proxima >= limite ? null : proxima + Math.floor((limite - 1 - proxima) / DIA_MS) * DIA_MS;

export const mejorOferta = (ofertas: Oferta[], deLaLiga: boolean): Oferta | null =>
  ofertas.filter((o) => (o.de === null) === deLaLiga).sort((a, b) => b.importe - a.importe)[0] ?? null;

/** Para seguir pudiendo alinear un once. */
const MINIMOS: Record<string, number> = { Portero: 1, Defensa: 3, Centrocampista: 3, Delantero: 1 };
const ONCE = 11;
const hayOnce = (js: { posicion: string | null }[]) =>
  js.length >= ONCE && Object.entries(MINIMOS).every(([p, n]) => js.filter((j) => j.posicion === p).length >= n);

export type Vendible = {
  jugador: JugadorLiga;
  /** Lo que se espera cobrar. */
  cobro: number;
  /** Lo que se dejaría de ganar en 14 días; negativo si se espera que baje. */
  coste: number;
  /** Puntos esperados en el próximo partido; null si no se sabe. */
  puntos: number | null;
};
/** Parte de lo que falta que tiene que cubrir una venta para contar con ella. */
const APORTES = [0, 0.05, 0.2];
const MAX_SUPLENTES = 5;
/** Lo que se penaliza cada venta, como parte de lo que falta. */
const POR_VENTA = 0.03;
export type Venta = { ventas: Vendible[]; reunes: number; coste: number };

/**
 * Las ventas que menos se echarían de menos para reunir `falta`. Los once que más puntos
 * se espera que den solo se tocan si no basta con vender a unos pocos de los demás. null si ni así llega.
 */
export function ventasPara(falta: number, plantilla: Vendible[]): Venta | null {
  if (falta <= 0) return { ventas: [], reunes: 0, coste: 0 };
  const titulares = new Set([...plantilla].sort((a, b) => (b.puntos ?? 0) - (a.puntos ?? 0)).slice(0, ONCE));
  const probar = (candidatos: Vendible[], orden: (a: Vendible, b: Vendible) => number): Venta | null => {
    let elegidas: Vendible[] = [];
    const suma = (vs: Vendible[]) => vs.reduce((n, v) => n + v.cobro, 0);
    for (const v of [...candidatos].sort(orden)) {
      if (suma(elegidas) >= falta) break;
      if (hayOnce(plantilla.filter((x) => x !== v && !elegidas.includes(x)).map((x) => x.jugador))) elegidas.push(v);
    }
    if (suma(elegidas) < falta) return null;
    // Las que al final sobran se quedan, empezando por la que más costaría.
    for (const v of [...elegidas].sort((a, b) => b.coste - a.coste)) {
      if (suma(elegidas) - v.cobro >= falta) elegidas = elegidas.filter((x) => x !== v);
    }
    return { ventas: elegidas, reunes: suma(elegidas), coste: elegidas.reduce((n, v) => n + v.coste, 0) };
  };
  // Por lo que cuesta cada euro o por los más caros, contando o no con los que aportan poco.
  // Cada venta de más también cuesta: vender a diez baratos para llegar no es un plan.
  const mejor = (candidatos: Vendible[]) =>
    APORTES.flatMap((parte) => {
      const ayudan = candidatos.filter((v) => v.cobro >= falta * parte);
      return [probar(ayudan, (a, b) => a.coste / a.cobro - b.coste / b.cobro), probar(ayudan, (a, b) => b.cobro - a.cobro)];
    })
      .filter((v) => v !== null)
      .map((v) => ({ v, total: v.coste + v.ventas.length * falta * POR_VENTA }))
      .sort((a, b) => a.total - b.total)[0]?.v ?? null;
  const suplentes = mejor(plantilla.filter((v) => !titulares.has(v)));
  return suplentes && suplentes.ventas.length <= MAX_SUPLENTES ? suplentes : (mejor(plantilla) ?? suplentes);
}
