import type { DatosLiga } from "../worker/src/laliga";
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

export async function cargarProyecciones(): Promise<Proyecciones> {
  const res = await fetch(`${BASE_PATH}/proyecciones.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Proyecciones;
}
