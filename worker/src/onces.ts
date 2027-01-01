import { primerPartido, sugerirOnce, type Once } from "../../lib/alineacion.ts";
import { clubCorto } from "../../lib/formato.ts";
import type { FicheroAlineaciones, Partidos } from "../../lib/inteligencia.ts";
import type { Pagina } from "../../lib/onces.ts";
import type { DatosLiga } from "./laliga.ts";

const MINUTO = 60_000;
/** Los onces salen más o menos una hora antes: se empieza a mirar un poco antes, y cada poco. */
const DESDE = 75 * MINUTO;
const CADA = 5 * MINUTO;
/** Si a estas alturas no se han podido leer, se avisa igual para mirarlos a mano. */
const RECORDAR = 40 * MINUTO;
/** Más tarde ya no daría tiempo a cambiar nada. */
const HASTA = 8 * MINUTO;
const ALINEACIONES = "https://www.futbolfantasy.com/laliga/posibles-alineaciones";

/** Lo mirado de una jornada. `listo`: no hay nada más que avisar. */
export type OncesMirados = { jornada: number; en: number; recordado?: boolean; listo?: boolean };
/** Club → jugador de LaLiga → 1 si es titular y 0 si no. */
export type Confirmados = Record<string, Record<string, number>>;

/** Cuándo toca volver a mirar; null si ya no hace falta. */
export function proximaMirada(proxima: { jornada: number; empieza: number } | null, previo: OncesMirados | undefined): number | null {
  if (!proxima) return null;
  const suyo = previo?.jornada === proxima.jornada ? previo : undefined;
  if (suyo?.listo) return null;
  const cuando = Math.max(proxima.empieza - DESDE, suyo ? suyo.en + CADA : 0);
  return cuando > proxima.empieza - HASTA ? null : cuando;
}

export const tocaRecordar = (empieza: number, ahora: number) => empieza - ahora <= RECORDAR;

/** El once oficial de un club con los identificadores de LaLiga; null si aún no está confirmado. */
export function confirmar(pagina: Pagina, jornada: number, ids: Record<string, string>): Record<string, number> | null {
  if (!pagina.confirmado || pagina.jornada !== jornada) return null;
  const titulares = new Set(pagina.jugadores.filter((j) => j.prob === 1).map((j) => j.id));
  return Object.fromEntries(Object.entries(ids).map(([id, suyo]) => [id, titulares.has(suyo) ? 1 : 0]));
}

/** Las alineaciones probables, con las oficiales en los clubes que ya la tienen. */
export const conConfirmados = (f: FicheroAlineaciones, jornada: number, c: Confirmados): FicheroAlineaciones => ({
  ...f,
  clubes: { ...f.clubes, ...Object.fromEntries(Object.entries(c).map(([id, jugadores]) => [id, { ...f.clubes[id], jornada, jugadores }])) },
});

const lista = new Intl.ListFormat("es");
/** «Entra Koke», «Salen Olmo y Koke». */
const mover = (verbo: string, js: { nombre: string }[]) => (js.length ? [`${verbo}${js.length > 1 ? "n" : ""} ${lista.format(js.map((j) => j.nombre))}`] : []);

function textoOnce(o: Once, jornada: number): string {
  return [
    `Once sugerido para la J${jornada} (${o.formacion.join("-")}, unos ${Math.round(o.total)} puntos):`,
    ...o.lineas.filter((l) => l.length).map((l) => l.map((j) => j.nombre + (j === o.capitan ? " (C)" : "")).join(", ")),
    ...(o.suplentes.length ? [`Banquillo: ${o.suplentes.map((j) => j.nombre).join(", ")}`] : []),
    ...(o.entrenador ? [`Entrenador: ${o.entrenador.nombre}`] : []),
  ].join("\n");
}

/** Quién sale del primer partido y qué cambiar; null si no tienes a nadie en él. */
export function mensajeOnces(datos: DatosLiga, partidos: Partidos, onces: FicheroAlineaciones, c: Confirmados, ahora: number): string | null {
  const equipo = datos.miEquipo?.id;
  const antes = equipo ? sugerirOnce(datos, equipo, partidos, onces, ahora) : null;
  const primero = antes && primerPartido(antes, antes.opciones[0], partidos);
  if (!primero) return null;
  const mirar = [...primero.once.map((x) => x.jugador), ...primero.otros];
  if (!mirar.length) return null;

  const s = sugerirOnce(datos, equipo!, partidos, conConfirmados(onces, antes.jornada, c), ahora)!;
  const o = s.opciones[0];
  const partido = primero.partidos.map(([l, v]) => `${clubCorto(l)} – ${clubCorto(v)}`).join(" y ");
  const oficial = (id: string) => c[partidos.jugadores[id]?.club ?? ""]?.[id];
  const lineas = mirar.map((j) => {
    const si = oficial(j.id);
    return si === undefined ? `❔ ${j.nombre}: sin confirmar (${Math.round(j.titular! * 100)} %)` : si ? `✅ ${j.nombre}: titular` : `❌ ${j.nombre}: no es titular`;
  });
  const sabidos = mirar.some((j) => oficial(j.id) !== undefined);
  const todos = mirar.every((j) => oficial(j.id) !== undefined);

  const ids = (x: Once) => new Set(x.lineas.flat().map((j) => j.id));
  const [eran, son] = [ids(antes.opciones[0]), ids(o)];
  const entran = o.lineas.flat().filter((j) => !eran.has(j.id));
  const salen = antes.opciones[0].lineas.flat().filter((j) => !son.has(j.id));
  const cambio = !sabidos ? null : entran.length || salen.length ? ["Cambia el once sugerido:", ...mover("Entra", entran), ...mover("Sale", salen)].join("\n") : "El once sugerido no cambia.";
  return [
    sabidos ? `📋 Onces oficiales: ${partido}` : `⏰ ${partido}: aún no veo los onces oficiales`,
    lineas.join("\n"),
    ...(todos ? [] : [`Compruébalo aquí: ${ALINEACIONES}`]),
    ...(cambio ? [cambio] : []),
    textoOnce(o, s.jornada),
    ...(o.huecos ? [`⚠️ Te ${o.huecos === 1 ? "falta 1 jugador" : `faltan ${o.huecos} jugadores`} para un once completo.`] : []),
    ...((datos.miEquipo!.saldo ?? 0) < 0 ? ["⚠️ Estás en negativo: si sigues así al empezar, no puntúas."] : []),
    `La jornada empieza en ${cuenta(s.empieza - ahora)}. El once lo pones tú en la app de LaLiga.`,
  ].join("\n\n");
}

function cuenta(ms: number): string {
  const min = Math.max(1, Math.round(ms / MINUTO));
  return min < 120 ? `${min} min` : `${Math.round(min / 60)} h`;
}
