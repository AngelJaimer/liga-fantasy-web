import { DurableObject } from "cloudflare:workers";
import type { Env } from "./index.ts";

/** Cada cuenta suma peticiones a LaLiga desde el mismo sitio: con muchas podría bloquearlo. */
const MAX_AMIGOS = 10;
const INVITACION_TTL = 14 * 86_400_000;

type Ficha = { nombre: string; hash: string; creadaEn: number };
/** Un enlace de liga: enseña una sola liga de una cuenta, sin nada privado de su dueño. */
type Grupo = { secreto: string; cuenta: string; ligaId: string; creadoEn: number };
export type Amigo = { id: string; nombre: string; creadaEn: number; aceptada: boolean };

const aleatorio = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

async function resumir(secreto: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secreto));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** «amigo.<id>.<secreto>», «invitacion.…» o «grupo.…»; null si no tiene esa forma. */
export function partir(texto: string, tipo: "amigo" | "invitacion" | "grupo"): { id: string; secreto: string } | null {
  const m = texto.match(/^(amigo|invitacion|grupo)\.([0-9a-f]{16})\.([0-9a-f]{48})$/);
  return m && m[1] === tipo ? { id: m[2], secreto: m[3] } : null;
}

/**
 * Quién puede entrar. De las invitaciones y las claves solo guarda resúmenes, que no se pueden
 * volver a leer. La clave la crea el amigo al aceptar, así que quien invita no la conoce.
 * Los enlaces de liga sí se guardan enteros: son para repartirlos y hay que poder copiarlos otra vez.
 */
export class Registro extends DurableObject<Env> {
  private leer(tipo: "invitaciones" | "amigos"): Record<string, Ficha> {
    return this.ctx.storage.kv.get<Record<string, Ficha>>(tipo) ?? {};
  }

  private guardar(tipo: "invitaciones" | "amigos", fichas: Record<string, Ficha>) {
    this.ctx.storage.kv.put(tipo, fichas);
  }

  private invitacionesVivas(): Record<string, Ficha> {
    return Object.fromEntries(
      Object.entries(this.leer("invitaciones")).filter(([, f]) => Date.now() - f.creadaEn < INVITACION_TTL)
    );
  }

  /** La invitación, que solo se enseña esta vez; null si ya no cabe nadie más. */
  async invitar(nombre: string): Promise<string | null> {
    const id = aleatorio(8);
    const secreto = aleatorio(24);
    const hash = await resumir(secreto);
    const vivas = this.invitacionesVivas();
    if (Object.keys(vivas).length + Object.keys(this.leer("amigos")).length >= MAX_AMIGOS) return null;
    this.guardar("invitaciones", { ...vivas, [id]: { nombre, hash, creadaEn: Date.now() } });
    return `invitacion.${id}.${secreto}`;
  }

  /** Gasta la invitación y devuelve la clave personal. */
  async aceptar(invitacion: string): Promise<{ id: string; clave: string; nombre: string } | null> {
    const p = partir(invitacion, "invitacion");
    if (!p) return null;
    const hash = await resumir(p.secreto);
    const id = aleatorio(8);
    const secreto = aleatorio(24);
    const suyo = await resumir(secreto);
    // Sin esperas desde aquí: dos a la vez no pueden gastar la misma.
    const { [p.id]: ficha, ...resto } = this.invitacionesVivas();
    if (!ficha || ficha.hash !== hash) return null;
    this.guardar("invitaciones", resto);
    this.guardar("amigos", { ...this.leer("amigos"), [id]: { nombre: ficha.nombre, hash: suyo, creadaEn: Date.now() } });
    return { id, clave: `amigo.${id}.${secreto}`, nombre: ficha.nombre };
  }

  async validar(id: string, secreto: string): Promise<{ nombre: string } | null> {
    const hash = await resumir(secreto);
    const ficha = this.leer("amigos")[id];
    return ficha && ficha.hash === hash ? { nombre: ficha.nombre } : null;
  }

  lista(): Amigo[] {
    const de = (fichas: Record<string, Ficha>, aceptada: boolean) =>
      Object.entries(fichas).map(([id, f]) => ({ id, nombre: f.nombre, creadaEn: f.creadaEn, aceptada }));
    return [...de(this.leer("amigos"), true), ...de(this.invitacionesVivas(), false)];
  }

  private grupos(): Record<string, Grupo> {
    return this.ctx.storage.kv.get<Record<string, Grupo>>("grupos") ?? {};
  }

  /** La clave del enlace de esa liga. Con `nuevo`, la anterior deja de valer. */
  compartir(cuenta: string, ligaId: string, nuevo: boolean): string {
    const previa = this.compartidas(cuenta)[ligaId];
    if (previa && !nuevo) return previa;
    this.dejarDeCompartir(cuenta, ligaId);
    const id = aleatorio(8);
    const secreto = aleatorio(24);
    this.ctx.storage.kv.put("grupos", { ...this.grupos(), [id]: { secreto, cuenta, ligaId, creadoEn: Date.now() } });
    return `grupo.${id}.${secreto}`;
  }

  /** La clave de cada liga que comparte una cuenta. */
  compartidas(cuenta: string): Record<string, string> {
    return Object.fromEntries(
      Object.entries(this.grupos()).filter(([, g]) => g.cuenta === cuenta).map(([id, g]) => [g.ligaId, `grupo.${id}.${g.secreto}`])
    );
  }

  /** Sin liga, todas las de la cuenta. */
  dejarDeCompartir(cuenta: string, ligaId?: string): void {
    const quedan = Object.entries(this.grupos()).filter(([, g]) => g.cuenta !== cuenta || (ligaId && g.ligaId !== ligaId));
    this.ctx.storage.kv.put("grupos", Object.fromEntries(quedan));
  }

  async validarGrupo(id: string, secreto: string): Promise<{ cuenta: string; ligaId: string } | null> {
    const g = this.grupos()[id];
    // Con resúmenes, lo que tarda en comparar no dice cuánto se ha acertado.
    return g && (await resumir(g.secreto)) === (await resumir(secreto)) ? { cuenta: g.cuenta, ligaId: g.ligaId } : null;
  }

  quitar(id: string): void {
    this.dejarDeCompartir(`amigo:${id}`);
    for (const tipo of ["invitaciones", "amigos"] as const) {
      const fichas = this.leer(tipo);
      delete fichas[id];
      this.guardar(tipo, fichas);
    }
  }
}
