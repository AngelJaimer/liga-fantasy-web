import type { DatosVivos } from "./ligaViva";
import type { Probable } from "../worker/src/estimacion";

/** Quien entra con el enlace de una liga dice qué equipo es suyo y, si quiere, su saldo. Solo lo guarda su navegador. */
export type Yo = { equipo: string; saldo?: number; saldoEn?: number };

/** Los datos del enlace no traen equipo propio: se pone el elegido, como si fuera el de la cuenta. */
export function comoInvitado(datos: DatosVivos, yo: Yo): DatosVivos {
  if (!datos.equipos.some((e) => e.id === yo.equipo)) return datos;
  const saldo = yo.saldo ?? null;
  return { ...datos, miEquipo: { id: yo.equipo, saldo, disponible: saldo, ofertas: null } };
}

/** Lo que calcularíamos de su saldo sin que lo diga; null si aún no hay estimación. */
export const estimadoDe = (datos: DatosVivos, equipoId: string): Probable | null =>
  datos.saldos?.equipos.find((e) => e.equipoId === equipoId)?.probable ?? null;

const MAXIMO = 2_000e6;

/** «12,5» son millones y «12.500.000», euros. null si no se entiende. */
export function leerSaldo(texto: string, negativo: boolean): number | null {
  const limpio = texto.replace(/[\s€]/g, "").replace(/^[-−]/, "");
  if (!/^\d+([.,]\d+)*$/.test(limpio)) return null;
  const separadores = limpio.match(/[.,]/g)?.length ?? 0;
  // Con dos separadores, o sin ninguno y seis cifras o más, está escrito entero.
  const entero = separadores > 1 || (separadores === 0 && limpio.length >= 6);
  const n = entero ? Number(limpio.replace(/[.,]/g, "")) : Math.round(Number(limpio.replace(",", ".")) * 1e6);
  if (!Number.isFinite(n) || n > MAXIMO) return null;
  return negativo || /^\s*[-−]/.test(texto) ? -n || 0 : n;
}

/** La clave que hay en un enlace de liga o de cuenta pegado entero; si no lo es, lo escrito tal cual. */
export const claveDe = (texto: string) => texto.trim().match(/#(?:liga|clave)=((?:grupo|amigo)\.[0-9a-f]+\.[0-9a-f]+)$/)?.[1] ?? texto.trim();
