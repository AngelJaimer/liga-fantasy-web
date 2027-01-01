#!/usr/bin/env node
/**
 * Actualiza el fichero de alineaciones probables que lee /inteligencia. Solo relee los clubes
 * a los que les toca, según lo que falte para su partido (alineaciones.mjs).
 *
 * Uso: node scripts/calcular-alineaciones.mjs <fichero>. Lo ejecuta .github/workflows/alineaciones.yml
 */
import { readFileSync, writeFileSync } from "node:fs";
import { caduca, emparejar, leerPagina, slugDe } from "./alineaciones.mjs";

const API = "https://fantasy-api.llt-services.com";
const FF = "https://www.futbolfantasy.com/laliga/equipos";
const PAUSA = 1500;
const ENTRENADOR = "5";

const salida = process.argv[2];
if (!salida) throw new Error("Falta el fichero de salida");
const leer = (f) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
const pedir = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res;
};

const ahora = Date.now();
const partidos = leer(new URL("../public/partidos.json", import.meta.url));
const clubes = leer(salida)?.clubes ?? {};
const toca = Object.entries(partidos.clubes).flatMap(([id, c]) => {
  const proximo = c.proximos.find((p) => Date.parse(p.fecha) > ahora);
  // Sin los identificadores, el Worker no puede saber quién es quién en el once oficial.
  const hace = ahora - Date.parse((clubes[id]?.ids && clubes[id].en) ?? 0);
  return proximo && hace >= caduca(Date.parse(proximo.fecha) - ahora) ? [id] : [];
});
if (!toca.length) {
  console.log("Todo al día");
  process.exit(0);
}

const slugs = Object.fromEntries((await (await pedir(`${API}/api/v3/teams-master?x-lang=es`)).json()).map((t) => [t.id, t.slug]));
const jugadores = await (await pedir(`${API}/api/v1/competition/1/players?x-lang=es`)).json();
let fallos = 0;
for (const id of toca) {
  const ruta = slugDe(slugs[id]);
  try {
    const { jornada, confirmado, jugadores: leidos } = leerPagina(await (await pedir(`${FF}/${ruta}`)).text());
    const plantilla = jugadores
      .filter((j) => String(j.teamId) === id && String(j.positionId) !== ENTRENADOR)
      .map((j) => ({ id: String(j.id), nombre: j.nickname ?? j.name ?? "", valor: Number(j.marketValue), puntos: j.points }));
    const { prob, ids, sin } = emparejar(leidos, plantilla);
    const once = Object.values(prob).reduce((a, b) => a + b, 0);
    // Juegan 11: si no salen más o menos, la página ha cambiado y es mejor quedarse con lo anterior.
    if (!jornada || once < 8 || once > 13) throw new Error(`jornada ${jornada}, ${once.toFixed(1)} titulares`);
    // Con el once confirmado, los no convocados ya no salen en la página: se sabe de antes quiénes son.
    const previos = Object.fromEntries(Object.entries(clubes[id]?.ids ?? {}).filter(([j]) => plantilla.some((p) => p.id === j)));
    const fuera = confirmado ? Object.fromEntries(Object.keys(previos).map((j) => [j, 0])) : {};
    clubes[id] = { en: new Date(ahora).toISOString(), jornada, jugadores: { ...fuera, ...prob }, ids: { ...previos, ...ids }, ruta };
    if (sin.length) console.log(`${slugs[id]}: sin emparejar ${sin.join(", ")}`);
  } catch (e) {
    fallos++;
    console.warn(`${slugs[id] ?? id}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, PAUSA));
}
if (fallos === toca.length) throw new Error("No se pudo leer ningún club");
writeFileSync(salida, JSON.stringify({ actualizadoEn: new Date(ahora).toISOString(), clubes }));
console.log(`Leídos ${toca.length - fallos} clubes de ${toca.length}`);
