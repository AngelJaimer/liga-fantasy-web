import type { LigaSeguida } from "./ligaViva";
import { ClaveIncorrecta, LIGA_API_URL } from "./ligaViva";
import type { Estado } from "../worker/src/laliga";

/** Donde el navegador guarda la clave, de lectura o personal. */
export const CLAVE_GUARDADA = "liga-fantasy-clave-lectura";

/** La clave de un amigo con su propia cuenta; la de lectura no tiene esta forma. */
export const esPersonal = (clave: string | null) => !!clave?.startsWith("amigo.");

/** La clave del enlace de una liga: la enseña entera, pero sin nada privado de quien la conectó. */
export const esInvitado = (clave: string | null) => !!clave?.startsWith("grupo.");

export type Cuenta = Estado & {
  nombre: string;
  /** El enlace de cada liga que se comparte. Los Workers anteriores no lo dicen. */
  enlaces?: Record<string, string>;
};

async function pedir<T>(ruta: string, clave: string, cuerpo: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${LIGA_API_URL}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(clave && { Authorization: `Bearer ${clave}` }) },
    body: JSON.stringify(cuerpo),
  }).catch(() => {
    throw new Error("No se pudo conectar con el servidor. Prueba en un rato.");
  });
  if (res.status === 401) throw new ClaveIncorrecta("Esta cuenta ya no existe. Pide otra invitación.");
  const r = (await res.json().catch(() => null)) as { datos: T; error?: string } | null;
  if (!res.ok || !r) throw new Error(r?.error ?? `HTTP ${res.status}`);
  return r.datos;
}

export const aceptarInvitacion = (invitacion: string) =>
  pedir<{ clave: string; nombre: string }>("alta", "", { invitacion });

export const cuentaDe = (clave: string) => {
  const mia = <T>(accion: string, cuerpo?: Record<string, string>) => pedir<T>(`cuenta/${accion}`, clave, cuerpo);
  return {
    estado: () => mia<Cuenta>("estado"),
    iniciarLogin: () => mia<{ url: string }>("login/iniciar"),
    terminarLogin: (direccion: string) => mia<null>("login/terminar", { direccion }),
    ligas: () => mia<LigaSeguida[]>("ligas"),
    seguir: (id: string) => mia<null>("liga", { id }),
    quitar: (id: string) => mia<null>("liga/quitar", { id }),
    actualizar: (liga: string) => mia<null>("actualizar", { liga }),
    compartir: (liga: string) => mia<{ url: string }>("compartir", { liga }),
    dejarDeCompartir: (liga: string) => mia<null>("compartir/quitar", { liga }),
    iniciarAvisos: () => mia<{ url: string }>("avisos/iniciar"),
    terminarAvisos: () => mia<{ nombre: string }>("avisos/terminar"),
    quitarAvisos: () => mia<null>("avisos/quitar"),
    desconectar: () => mia<null>("desconectar"),
    borrar: () => mia<null>("borrar"),
  };
};
