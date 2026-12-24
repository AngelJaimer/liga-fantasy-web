import type { Saldos } from "../worker/src/saldos";

export type Pagadores = { seguro: string[]; quiza: string[] };

/** Ids de los equipos rivales a los que les llega para una cláusula. null si no se sabe. */
export function quienPuedePagar(saldos: Saldos | null | undefined, clausula: number): Pagadores | null {
  if (!saldos?.completo || saldos.equipos.length === 0) return null;
  const quien = (f: (min: number, max: number) => boolean) =>
    saldos.equipos.filter((e) => f(e.min, e.max)).map((e) => e.equipoId);
  return {
    seguro: quien((min) => min >= clausula),
    quiza: quien((min, max) => min < clausula && max >= clausula),
  };
}
