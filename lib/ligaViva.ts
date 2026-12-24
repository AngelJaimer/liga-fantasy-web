import type { DatosLiga, MercadoPublico } from "../worker/src/laliga";
import type { Premios } from "../worker/src/premios";
import type { Partidos } from "./inteligencia";
import type { Proyecciones } from "./robos";

// URL pública del Worker (ver worker/README.md). No es un secreto: la
// protección es la clave de lectura, que se comprueba en el servidor.
export const LIGA_API_URL = (process.env.NEXT_PUBLIC_LIGA_API_URL ?? "").replace(/\/$/, "");
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export class ClaveIncorrecta extends Error {}

export type DatosVivos = DatosLiga & { aviso: string | null };

export async function cargarLiga(clave: string): Promise<DatosVivos> {
  const res = await fetch(`${LIGA_API_URL}/liga`, {
    headers: { Authorization: `Bearer ${clave}` },
    cache: "no-store",
  });
  if (res.status === 401) throw new ClaveIncorrecta("Clave incorrecta");
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok || !cuerpo) throw new Error(cuerpo?.error ?? `HTTP ${res.status}`);
  return cuerpo as DatosVivos;
}

async function leerPublico<T>(ruta: string): Promise<T> {
  const res = await fetch(`${LIGA_API_URL}${ruta}`);
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok || !cuerpo) throw new Error(cuerpo?.error ?? `HTTP ${res.status}`);
  return cuerpo as T;
}

/** No necesita clave: el Worker solo publica jugador, precio y cierre. */
export const cargarMercado = () => leerPublico<MercadoPublico>("/mercado");

export type PremiosVivos = Premios & { actualizadoEn: string };

/** Tampoco necesita clave: es lo mismo que enseña el Google Sheet del grupo. */
export const cargarPremios = () => leerPublico<PremiosVivos>("/premios");

async function leerEstatico<T>(fichero: string): Promise<T> {
  const res = await fetch(`${BASE_PATH}/${fichero}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const cargarProyecciones = () => leerEstatico<Proyecciones>("proyecciones.json");
export const cargarPartidos = () => leerEstatico<Partidos>("partidos.json");
