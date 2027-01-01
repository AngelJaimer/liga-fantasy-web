import type { DatosLiga, MercadoPublico } from "../worker/src/laliga";
import type { Premios } from "../worker/src/premios";
import type { Operaciones, ValoresDiarios } from "../worker/src/saldos";
import type { Estimaciones } from "./alineacion";
import type { FicheroAlineaciones, Partidos } from "./inteligencia";
import type { Proyecciones } from "./robos";

// URL pública del Worker (ver worker/README.md). No es un secreto: la
// protección es la clave de lectura, que se comprueba en el servidor.
export const LIGA_API_URL = (process.env.NEXT_PUBLIC_LIGA_API_URL ?? "").replace(/\/$/, "");
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export class ClaveIncorrecta extends Error {}

export type DatosVivos = DatosLiga & { aviso: string | null };

async function leerConClave<T>(ruta: string, clave: string): Promise<T> {
  const res = await fetch(`${LIGA_API_URL}${ruta}`, {
    headers: { Authorization: `Bearer ${clave}` },
    cache: "no-store",
  });
  if (res.status === 401) throw new ClaveIncorrecta("Clave incorrecta");
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok || !cuerpo) throw new Error(cuerpo?.error ?? `HTTP ${res.status}`);
  return cuerpo as T;
}

export type LigaSeguida = {
  id: string;
  nombre: string;
  /** Si es la del grupo con premios en euros. Los Workers anteriores no lo dicen. */
  premios?: boolean;
};

/** Ligas que sigue el Worker; la primera es la principal. */
export const cargarLigas = (clave: string) => leerConClave<LigaSeguida[]>("/ligas", clave);

/** Sin id, el Worker responde con la principal. */
const deLiga = (ruta: string, id: string) => (id ? `${ruta}?liga=${encodeURIComponent(id)}` : ruta);

export const cargarLiga = (clave: string, id: string) => leerConClave<DatosVivos>(deLiga("/liga", id), clave);

/** Compras y ventas de toda la liga. Los Workers anteriores no tienen esta ruta. */
export const cargarOperaciones = (clave: string, id: string) =>
  leerConClave<Operaciones>(deLiga("/operaciones", id), clave).catch((e) => {
    // Una ruta que no existe responde sin CORS, y el navegador solo dice que falló.
    throw e instanceof TypeError ? new Error("puede que falte actualizar el Worker.") : e;
  });

/** Lo que se estimó antes de cada jornada. null si el Worker aún es de antes de guardarlo. */
export const cargarEstimaciones = (clave: string, id: string) =>
  leerConClave<Estimaciones>(deLiga("/alineaciones", id), clave).catch((e) => {
    if (e instanceof TypeError) return null;
    throw e;
  });

/** Lo que hace falta para probar fuera la estimación de saldos; sin nombres de mánagers. */
export const cargarAnalisis = (clave: string, id: string) => leerConClave<object>(deLiga("/analisis", id), clave);

/** Pide al Worker que baje los datos de LaLiga; si son de hace menos de 2 minutos, los deja. */
export async function pedirActualizacion(clave: string, id: string): Promise<string | null> {
  const res = await fetch(`${LIGA_API_URL}/actualizar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}` },
    body: JSON.stringify({ liga: id }),
  }).catch(() => {
    throw new Error("no se pudo conectar. Prueba en un rato.");
  });
  const r = (await res.json().catch(() => null)) as { actualizadoEn?: string | null; error?: string } | null;
  if (!res.ok || !r) throw new Error(r?.error ?? `HTTP ${res.status}`);
  return r.actualizadoEn ?? null;
}

async function leerPublico<T>(ruta: string): Promise<T> {
  // Sin la caché del navegador: tras actualizar enseñaría lo de antes.
  const res = await fetch(`${LIGA_API_URL}${ruta}`, { cache: "no-store" });
  const cuerpo = await res.json().catch(() => null);
  if (!res.ok || !cuerpo) throw new Error(cuerpo?.error ?? `HTTP ${res.status}`);
  return cuerpo as T;
}

/** Sin clave se ve el de la principal: el Worker solo publica jugador, precio y cierre. */
export const cargarMercado = (clave: string | null, id: string) =>
  clave ? leerConClave<MercadoPublico>(deLiga("/mercado", id), clave) : leerPublico<MercadoPublico>("/mercado");

export type PremiosVivos = Premios & { actualizadoEn: string };

/** Tampoco necesita clave. */
export const cargarPremios = () => leerPublico<PremiosVivos>("/premios");

async function leerEstatico<T>(fichero: string): Promise<T> {
  const res = await fetch(`${BASE_PATH}/${fichero}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const cargarProyecciones = () => leerEstatico<Proyecciones>("proyecciones.json");
export const cargarValores = () => leerEstatico<ValoresDiarios>("valores.json");
/** Las actualiza cada poco .github/workflows/alineaciones.yml en su rama, sin volver a publicar la web. */
const ALINEACIONES_URL = "https://raw.githubusercontent.com/AngelJaimer/liga-fantasy-web/datos/alineaciones.json";
export async function cargarAlineaciones(): Promise<FicheroAlineaciones> {
  const res = await fetch(ALINEACIONES_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as FicheroAlineaciones;
}

export const cargarPartidos = () => leerEstatico<Partidos>("partidos.json");
