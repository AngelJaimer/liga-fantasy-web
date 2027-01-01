#!/usr/bin/env node
/**
 * Genera public/partidos.json: próximos partidos de cada club, lo favorable que
 * es cada rival y el rendimiento de cada jugador. Todo sale de la API pública.
 *
 * Los puntos esperados se calculan en lib/puntos.ts con los minutos de cada partido, la media de un
 * titular en cada posición y lo favorable que es el rival.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SALIDA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/partidos.json");
const BASE = "https://fantasy-api.llt-services.com";
const CMP = `${BASE}/api/v1/competition/1`;
const JORNADAS = 38;
const TERMINADO = 7;
/** Partidos medios que se suman a cada club para que una goleada no lo dispare. */
const SUAVIZADO = 5;
const PROXIMOS = 4;
const MIN_PARTIDOS = 3;

async function leer(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.json();
}
/** Lo publicado la última vez: las tarjetas solo se vuelven a pedir si el jugador ha jugado desde entonces. */
function anterior() {
  try {
    return JSON.parse(readFileSync(SALIDA, "utf8"));
  } catch {
    return null;
  }
}
/** Desde aquí se cuenta como titular: lo mismo que en lib/puntos.ts. */
const MIN_TITULAR = 46;
const POSICIONES = { 1: "Portero", 2: "Defensa", 3: "Centrocampista", 4: "Delantero" };
const redondear = (n) => Math.round(n * 100) / 100;
const media = (ns) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0);

const semana = await leer(`${CMP}/week/current?x-lang=es`);
const partidos = [];
for (let n = 1; n <= Math.min(JORNADAS, semana.weekNumber + PROXIMOS); n++) {
  for (const p of await leer(`${CMP}/calendar?weekNumber=${n}&x-lang=es`)) partidos.push({ ...p, jornada: n });
  await new Promise((r) => setTimeout(r, 200));
}
const plantillas = await leer(`${CMP}/players?x-lang=es`);
// Partidos adelantados de una jornada lejana (por la Supercopa, por ejemplo): sus puntos ya se saben,
// y de esas jornadas solo hace falta la fecha.
const lejanos = [];
for (const n of new Set(plantillas.flatMap((j) => (j.weekPoints ?? []).map((w) => w.weekNumber)))) {
  if (n <= semana.weekNumber + PROXIMOS) continue;
  for (const p of await leer(`${CMP}/calendar?weekNumber=${n}&x-lang=es`)) lejanos.push({ ...p, jornada: n });
}
const jugados = partidos.filter((p) => p.matchState === TERMINADO && p.localScore !== null);

const goles = new Map(); // club → { favor, contra, n }
const sumar = (club, favor, contra) => {
  const g = goles.get(club) ?? { favor: 0, contra: 0, n: 0 };
  goles.set(club, { favor: g.favor + favor, contra: g.contra + contra, n: g.n + 1 });
};
for (const p of jugados) {
  sumar(p.localId, p.localScore, p.visitorScore);
  sumar(p.visitorId, p.visitorScore, p.localScore);
}
const golesMedios = media(jugados.flatMap((p) => [p.localScore, p.visitorScore])) || 1;
/** 1 = club medio; 1,2 = marca (o encaja) un 20 % más. */
const relativo = (club, que) => {
  const g = goles.get(club) ?? { favor: 0, contra: 0, n: 0 };
  return (g[que] + SUAVIZADO * golesMedios) / (g.n + SUAVIZADO) / golesMedios;
};

/** Probabilidad de cada marcador si los goles llegan al azar con esa media. */
const poisson = (media, n) => (n ? (poisson(media, n - 1) * media) / n : Math.exp(-media));
/** De ganar y de empatar, por lo que marca y encaja cada uno. Para los entrenadores: 5 y 2 puntos. */
function resultado(club, rival, casa) {
  const marca = golesMedios * relativo(club, "favor") * relativo(rival, "contra") * (casa ? 1.1 : 0.9);
  const encaja = golesMedios * relativo(club, "contra") * relativo(rival, "favor") * (casa ? 0.9 : 1.1);
  let gana = 0;
  let empata = 0;
  for (let a = 0; a <= 8; a++) {
    empata += poisson(marca, a) * poisson(encaja, a);
    for (let b = 0; b < a; b++) gana += poisson(marca, a) * poisson(encaja, b);
  }
  return { gana: redondear(gana), empata: redondear(empata) };
}

const clubes = {};
for (const c of await leer(`${BASE}/api/v3/teams-master?x-lang=es`)) clubes[c.id] = { nombre: c.name, proximos: [] };
const ahora = Date.now();
const futuros = partidos
  .filter((p) => p.matchState !== TERMINADO && Date.parse(p.matchDate) > ahora)
  .sort((a, b) => Date.parse(a.matchDate) - Date.parse(b.matchDate));
for (const p of futuros) {
  for (const [club, rival, casa] of [[p.localId, p.visitorId, true], [p.visitorId, p.localId, false]]) {
    const lista = clubes[club]?.proximos;
    if (!lista || lista.length >= PROXIMOS) continue;
    const campo = casa ? 1.1 : 0.9;
    lista.push({
      jornada: p.jornada,
      fecha: new Date(p.matchDate).toISOString(),
      rival: clubes[rival]?.nombre ?? "?",
      casa,
      // Más de 1 = favorable. A un defensa le conviene un rival que marca poco;
      // a un delantero, uno que encaja mucho.
      defensa: redondear(campo / relativo(rival, "favor")),
      ataque: redondear(campo * relativo(rival, "contra")),
      ...resultado(club, rival, casa),
    });
  }
}

// Comienzo de cada jornada. Un partido adelantado no cuenta: hacen falta 4 en 3 días.
const TRES_DIAS = 3 * 86_400_000;
const inicios = {};
const conFecha = [...partidos, ...lejanos];
for (const n of new Set(conFecha.map((p) => p.jornada))) {
  const horas = conFecha.filter((p) => p.jornada === n).map((p) => Date.parse(p.matchDate)).sort((a, b) => a - b);
  const primero = horas.find((h, i) => horas[i + 3] - h <= TRES_DIAS);
  if (primero) inicios[n] = new Date(primero).toISOString();
}

const ultimas = [...new Set(jugados.map((p) => p.jornada))].sort((a, b) => b - a).slice(0, 5);
const jugadores = {};
const todos = [];
// Nombre y puntos en cada jornada, entrenadores incluidos: para los perfiles de rivales.
const historial = {};
for (const j of plantillas) {
  const semanas = j.weekPoints ?? [];
  const porJornada = Array(Math.max(0, ...semanas.map((w) => w.weekNumber))).fill(null);
  for (const w of semanas) porJornada[w.weekNumber - 1] = w.points;
  historial[j.id] = { nombre: j.nickname ?? j.name ?? String(j.id), puntos: porJornada };
  if (String(j.positionId) === "5") continue;
  const puntos = semanas.map((w) => w.points);
  todos.push(...puntos);
  const recientes = semanas.filter((w) => ultimas.includes(w.weekNumber)).map((w) => w.points);
  jugadores[j.id] = {
    club: String(j.teamId),
    estado: j.playerStatus ?? null,
    media: puntos.length >= MIN_PARTIDOS ? redondear(media(puntos)) : null,
    ultimos5: recientes.length ? redondear(media(recientes)) : null,
    jugados5: recientes.length,
  };
}
if (todos.length < 1000 && semana.weekNumber > 5) throw new Error("Muy pocos datos de puntos");

/**
 * Amarillas de la temporada y minutos de cada partido. Solo están en la ficha de cada jugador, así que
 * se va despacio y, si LaLiga corta, se publica sin lo que falte. Una doble amarilla no cuenta para el ciclo de sanción.
 */
const antes = anterior();
const jugadas = (id, de) => (de?.historial?.[id]?.puntos ?? []).filter((p) => p !== null).length;
const pendientes = [];
for (const [id, j] of Object.entries(jugadores)) {
  const n = historial[id].puntos.filter((p) => p !== null).length;
  const ya = antes?.jugadores?.[id]?.amarillas;
  const minutos = antes?.historial?.[id]?.minutos;
  if (n === 0) j.amarillas = 0;
  else if (ya !== undefined && minutos && jugadas(id, antes) === n) {
    j.amarillas = ya;
    historial[id].minutos = minutos;
  } else pendientes.push(id);
}
const pedidas = pendientes.length;
let cortado = false;
await Promise.all(
  [0, 1, 2].map(async () => {
    while (pendientes.length && !cortado) {
      const id = pendientes.shift();
      try {
        const res = await fetch(`${CMP}/player/${id}?x-lang=es`, { signal: AbortSignal.timeout(20_000) });
        if (res.status === 403 || res.status === 429) cortado = true;
        if (res.ok) {
          const { playerStats = [] } = await res.json();
          jugadores[id].amarillas = playerStats.reduce((n, s) => n + (s.stats?.yellow_card?.[0] ?? 0), 0);
          const porJornada = new Map(playerStats.map((s) => [s.weekNumber, s.stats?.mins_played?.[0] ?? 0]));
          const minutos = historial[id].puntos.map((p, i) => (p === null ? null : (porJornada.get(i + 1) ?? null)));
          // Si aún falta el último partido, mañana se vuelve a pedir.
          if (minutos.every((m, i) => m !== null || historial[id].puntos[i] === null)) historial[id].minutos = minutos;
        }
      } catch {
        // Sin su dato esta vez: se vuelve a pedir en la próxima publicación.
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  })
);
// Lo que hace de media un titular de cada posición.
const titulares = {};
for (const [posicion, nombre] of Object.entries(POSICIONES)) {
  const suyos = plantillas.filter((j) => String(j.positionId) === posicion).flatMap((j) => {
    const { puntos, minutos } = historial[j.id];
    return puntos.filter((p, i) => p !== null && (minutos?.[i] ?? 0) >= MIN_TITULAR);
  });
  if (suyos.length >= 50) titulares[nombre] = redondear(media(suyos));
}
const sinTarjetas = Object.values(jugadores).filter((j) => j.amarillas === undefined).length;

writeFileSync(
  SALIDA,
  JSON.stringify({ actualizadoEn: new Date().toISOString(), titulares, inicios, clubes, jugadores, historial })
);
console.log(`Guardado: ${Object.keys(jugadores).length} jugadores, ${futuros.length} partidos por jugar, tarjetas y minutos pedidos de ${pedidas} (faltan ${sinTarjetas}), media de titular ${JSON.stringify(titulares)}`);
