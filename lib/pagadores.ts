import { DEUDA_MAXIMA, type SaldoRival, type Saldos } from "../worker/src/saldos.ts";

export type Pagadores = { seguro: string[]; quiza: string[] };

/** Lo que LaLiga deja deber al pujar, según el valor del equipo. */
export const margenDeuda = (valorEquipo: number | null | undefined) =>
  valorEquipo == null ? null : Math.round(valorEquipo * DEUDA_MAXIMA);

/** Seguro, si le llega en 9 de cada 10 estimaciones; quizá, mientras quepa en el máximo. */
export function puedePagar(e: Pick<SaldoRival, "min" | "max" | "probable">, clausula: number): "seguro" | "quiza" | "no" {
  if ((e.probable?.bajo ?? e.min) >= clausula) return "seguro";
  return Math.max(e.max, e.probable?.alto ?? e.max) >= clausula ? "quiza" : "no";
}

/** Ids de los equipos a los que les llega para una cláusula de `dueno`, sin contarlo. null si no se sabe. */
export function quienPuedePagar(saldos: Saldos | null | undefined, clausula: number, dueno: string): Pagadores | null {
  if (!saldos?.completo || saldos.equipos.length === 0) return null;
  const de = (nivel: ReturnType<typeof puedePagar>) =>
    saldos.equipos.filter((e) => e.equipoId !== dueno && puedePagar(e, clausula) === nivel).map((e) => e.equipoId);
  return { seguro: de("seguro"), quiza: de("quiza") };
}
