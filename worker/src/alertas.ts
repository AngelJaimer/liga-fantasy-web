import { NO_JUEGA, abreEn, evaluarRobo, ventanaCerradaHasta, type Proyecciones, type Robo } from "../../lib/robos.ts";
import type { DatosLiga, JugadorLiga } from "./laliga.ts";

const MINUTO = 60_000;
/** Se empieza un minuto antes de los 5 para releer saldo y cláusulas. */
export const ANTELACION = 6 * MINUTO;
const MAX_ROBOS = 5;

export type Telegram = { token: string; chat: number; nombre: string };
/** Los amigos usan el bot de quien invita: sin token propio, se le pide cada vez. */
export type TelegramGuardado = Omit<Telegram, "token"> & { token?: string };
type Apertura = { jugador: JugadorLiga; abre: number };

/** Cuándo se podrá pagar; 0 si ya se puede. En las 24 h antes de una jornada no se puede. */
function abreDeVerdad(j: JugadorLiga, datos: DatosLiga, ahora: number): number {
  const abre = abreEn(j, ahora);
  return ventanaCerradaHasta(datos.semana, abre || ahora) ?? abre;
}

/** Cláusulas de rivales que se abrirán después de `desde`, la primera delante. */
export function aperturas(datos: DatosLiga, desde: number, ahora: number): Apertura[] {
  const yo = datos.miEquipo?.id;
  if (!yo) return [];
  return datos.jugadores
    .filter((j) => j.equipoId !== yo && j.clausula)
    .map((jugador) => ({ jugador, abre: abreDeVerdad(jugador, datos, ahora) }))
    .filter((a) => a.abre > Math.max(desde, ahora))
    .sort((a, b) => a.abre - b.abre);
}

export type RoboListo = Robo & { abre: number; ganancia: number };

/** De esas aperturas, las que te llegan y dan beneficio a 7 días; la mejor, delante. */
export function robosListos(lista: Apertura[], datos: DatosLiga, p: Proyecciones | null): RoboListo[] {
  const disponible = datos.miEquipo?.disponible ?? null;
  return lista
    .filter(({ jugador: j }) => !NO_JUEGA.includes(j.estado ?? ""))
    .filter(({ jugador: j }) => disponible === null || j.clausula! <= disponible)
    .flatMap(({ jugador, abre }) => {
      const robo = evaluarRobo(jugador, p);
      const ganancia = robo?.proyeccion ? robo.proyeccion[7] - robo.clausula : 0;
      return robo && ganancia > 0 ? [{ ...robo, abre, ganancia }] : [];
    })
    .sort((a, b) => b.ganancia - a.ganancia);
}

const millones = (n: number) => `${(n / 1e6).toFixed(1).replace(".", ",")} M€`;

export function mensajeRobos(robos: RoboListo[], datos: DatosLiga, ahora: number): string {
  const equipo = (id: string) => datos.equipos.find((e) => e.id === id)?.nombre ?? "un rival";
  const disponible = datos.miEquipo?.disponible ?? null;
  const lineas = robos.slice(0, MAX_ROBOS).map(
    (r) =>
      `${r.jugador.nombre} (${equipo(r.jugador.equipoId)}), en ${Math.max(1, Math.round((r.abre - ahora) / MINUTO))} min\n` +
      `Cláusula ${millones(r.clausula)} · valor ${millones(r.jugador.valor)} · en 7 días ${millones(r.proyeccion![7])} (+${millones(r.ganancia)})` +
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
