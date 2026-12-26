import { blindajesLibres, enPeligro, esRapido, robableEn, type EnPeligro } from "../../lib/blindajes.ts";
import { NO_JUEGA, abreEn, alVender, evaluarRobo, type Proyecciones, type Robo } from "../../lib/robos.ts";
import type { DatosLiga, JugadorLiga } from "./laliga.ts";

const MINUTO = 60_000;
/** Se empieza un minuto antes de los 5 para releer saldo y cláusulas. */
export const ANTELACION = 6 * MINUTO;
const MAX_ROBOS = 5;

export type Telegram = { token: string; chat: number; nombre: string };
/** Los amigos usan el bot de quien invita: sin token propio, se le pide cada vez. */
export type TelegramGuardado = Omit<Telegram, "token"> & { token?: string };
type Apertura = { jugador: JugadorLiga; abre: number };

/** Cláusulas, también las tuyas, que se abrirán después de `desde`, la primera delante. */
export function aperturas(datos: DatosLiga, desde: number, ahora: number): Apertura[] {
  if (!datos.miEquipo) return [];
  return datos.jugadores
    .filter((j) => j.clausula)
    .map((jugador) => ({ jugador, abre: robableEn(jugador, datos.semana, ahora) }))
    .filter((a) => a.abre > Math.max(desde, ahora))
    .sort((a, b) => a.abre - b.abre);
}

export type RoboListo = Robo & { abre: number; ganancia: number };

/** De esas aperturas, las que te llegan y dan beneficio a 7 días; la mejor, delante. */
export function robosListos(lista: Apertura[], datos: DatosLiga, p: Proyecciones | null): RoboListo[] {
  const disponible = datos.miEquipo?.disponible ?? null;
  return lista
    .filter(({ jugador: j }) => j.equipoId !== datos.miEquipo?.id)
    .filter(({ jugador: j }) => !NO_JUEGA.includes(j.estado ?? ""))
    .filter(({ jugador: j }) => disponible === null || j.clausula! <= disponible)
    .flatMap(({ jugador, abre }) => {
      const robo = evaluarRobo(jugador, p);
      const ganancia = robo?.proyeccion ? alVender(robo.proyeccion[7]) - robo.clausula : 0;
      return robo && ganancia > 0 ? [{ ...robo, abre, ganancia }] : [];
    })
    .sort((a, b) => b.ganancia - a.ganancia);
}

/** De esas aperturas, las tuyas que a un rival le conviene pagar; la que más se perdería, delante. */
export function defensasListas(lista: Apertura[], datos: DatosLiga, p: Proyecciones | null, ahora: number): EnPeligro[] {
  const ids = new Set(lista.map((a) => a.jugador.id));
  return datos.miEquipo ? enPeligro(datos, datos.miEquipo.id, p, ahora).filter((e) => ids.has(e.robo.jugador.id)) : [];
}

const millones = (n: number) => `${(n / 1e6).toFixed(1).replace(".", ",")} M€`;

export function mensajeRobos(robos: RoboListo[], datos: DatosLiga, ahora: number): string {
  const equipo = (id: string) => datos.equipos.find((e) => e.id === id)?.nombre ?? "un rival";
  const disponible = datos.miEquipo?.disponible ?? null;
  const lineas = robos.slice(0, MAX_ROBOS).map(
    (r) =>
      `${r.jugador.nombre} (${equipo(r.jugador.equipoId)}), en ${Math.max(1, Math.round((r.abre - ahora) / MINUTO))} min\n` +
      `Cláusula ${millones(r.clausula)} · valor ${millones(r.jugador.valor)} · vendido en 7 días, unos ${millones(alVender(r.proyeccion![7]))} (+${millones(r.ganancia)})` +
      (blindajesLibres(datos, r.jugador.equipoId) === 0 ? "\nA su mánager no le quedan blindajes" : "") +
      (r.jugador.estado === "doubtful" ? "\nOjo: es duda" : "")
  );
  const resto = robos.length - lineas.length;
  return [
    robos.length === 1 ? "🔓 Robo a punto de abrirse" : `🔓 ${robos.length} robos a punto de abrirse`,
    ...lineas,
    ...(resto > 0 ? [`Y ${resto} más en la web.`] : []),
    disponible === null
      ? "No se pudo leer tu saldo: comprueba si te llega."
      : `Tienes ${millones(disponible)} disponibles.`,
  ].join("\n\n");
}

export function mensajeDefensas(lista: EnPeligro[], datos: DatosLiga, ahora: number): string {
  const nombre = (id: string) => datos.equipos.find((e) => e.id === id)?.nombre ?? "un rival";
  const quedan = blindajesLibres(datos, datos.miEquipo!.id);
  const enNegativo = (datos.miEquipo!.saldo ?? 0) < 0;
  const lineas = lista.slice(0, MAX_ROBOS).map(({ robo, desde, pagadores }) => {
    const quien = pagadores && [...pagadores.seguro.map(nombre), ...pagadores.quiza.map((id) => `${nombre(id)} (quizá)`)];
    // Durante sus 14 días no deja blindarlo; con las cláusulas cerradas, sí.
    const bloqueado = abreEn(robo.jugador, ahora) > 0;
    const rapidos = pagadores ? [...pagadores.seguro, ...pagadores.quiza].filter((id) => esRapido(datos.rapidez?.[id])) : [];
    return (
      `${robo.jugador.nombre}, en ${Math.max(1, Math.round((desde - ahora) / MINUTO))} min` +
      (quedan === 0 ? "" : bloqueado ? ": blíndalo en cuanto se abra" : ": blíndalo ya") +
      `\nCláusula ${millones(robo.clausula)} · en 14 días ${millones(robo.proyeccion![14])}` +
      (quien?.length ? `\nPueden pagarlo: ${quien.join(", ")}` : "") +
      (rapidos.length ? `\nSuele robar en cuanto se abren: ${rapidos.map(nombre).join(", ")}` : "")
    );
  });
  const resto = lista.length - lineas.length;
  return [
    lista.length === 1 ? "🛡️ Te pueden quitar a un jugador" : `🛡️ Te pueden quitar a ${lista.length} jugadores`,
    ...lineas,
    ...(resto > 0 ? [`Y ${resto} más en la web.`] : []),
    (quedan === null
      ? "Comprueba si te quedan blindajes."
      : quedan === 0
        ? "No te quedan blindajes esta jornada."
        : `Te ${quedan === 1 ? "queda 1 blindaje" : `quedan ${quedan} blindajes`} esta jornada.`) +
      (enNegativo ? " En negativo no puedes subir la cláusula." : ""),
  ].join("\n\n");
}

/** Los fallos no llevan la dirección, que contiene el token. */
async function llamar(base: string, token: string, metodo: string, cuerpo: object): Promise<unknown> {
  const res = await fetch(`${base}/bot${token}/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res) throw new Error("No se pudo hablar con Telegram.");
  if (res.status === 401 || res.status === 404) throw new Error("Telegram no reconoce ese token.");
  if (!res.ok) throw new Error(`Telegram respondió ${res.status}.`);
  return ((await res.json()) as { result?: unknown }).result;
}

export async function enviar(base: string, t: Telegram, text: string): Promise<void> {
  await llamar(base, t.token, "sendMessage", { chat_id: t.chat, text });
}

/** El último chat privado que haya escrito al bot. */
export async function buscarChat(base: string, token: string): Promise<Telegram> {
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Error("Eso no parece el token que da BotFather.");
  type Mensaje = { message?: { chat?: { id: number; type: string; first_name?: string } } };
  const mensajes = ((await llamar(base, token, "getUpdates", {})) ?? []) as Mensaje[];
  const chat = mensajes.map((m) => m.message?.chat).findLast((c) => c?.type === "private");
  if (!chat) throw new Error("Abre tu bot en Telegram, pulsa Iniciar y vuelve a intentarlo.");
  return { token, chat: chat.id, nombre: chat.first_name ?? "tu chat" };
}

async function pedir(base: string, token: string, metodo: string): Promise<unknown> {
  const res = await fetch(`${base}/bot${token}/${metodo}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error("Telegram no responde. Prueba en un rato.");
  return ((await res.json()) as { result?: unknown }).result;
}

/** Enlace que abre el bot y le manda el código al pulsar Iniciar. */
export async function enlaceBot(base: string, token: string, codigo: string): Promise<string> {
  const { username } = ((await pedir(base, token, "getMe")) ?? {}) as { username?: string };
  if (!username) throw new Error("Telegram no ha dicho el nombre del bot.");
  return `https://t.me/${username}?start=${codigo}`;
}

/** El chat privado desde el que se mandó ese código; null si aún no ha llegado. */
export async function chatDelCodigo(base: string, token: string, codigo: string): Promise<Omit<Telegram, "token"> | null> {
  const nuevos = ((await pedir(base, token, "getUpdates")) ?? []) as {
    message?: { text?: string; chat?: { id: number; type?: string; first_name?: string } };
  }[];
  const m = nuevos.findLast((u) => u.message?.text === `/start ${codigo}` && u.message.chat?.type === "private");
  return m ? { chat: m.message!.chat!.id, nombre: m.message!.chat!.first_name ?? "Telegram" } : null;
}
