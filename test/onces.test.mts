import assert from "node:assert/strict";
import { test } from "node:test";
import type { FicheroAlineaciones, Partidos } from "../lib/inteligencia.ts";
import { leerPagina } from "../lib/onces.ts";
import type { DatosLiga } from "../worker/src/laliga.ts";
import { conConfirmados, confirmar, mensajeOnces, proximaMirada } from "../worker/src/onces.ts";

const MIN = 60_000;
const AHORA = Date.parse("2027-01-02T12:05:00Z");
const EMPIEZA = AHORA + 55 * MIN;
const ficha = (id: number, prob: string) =>
  `<div class="jugador_${id} tipo_campo campo" data-index="1">\n<a class="camiseta " data-probabilidad="${prob}" href="#">x</a>`;
const titulo = (estado: string) =>
  `<span data-probable="Alineación probable del Rayo" data-confirmed="Alineación confirmada del Rayo">Alineación ${estado} del Rayo</span>&nbsp;<span class="jornada">18</span>`;
const pagina = (titulares: number[], suplentes: number[], estado = "confirmada") =>
  titulo(estado) + titulares.map((i) => ficha(i, "100%")).join("") + suplentes.map((i) => ficha(i, "0%")).join("");
const ONCE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

test("onces: oficial solo cuando hay 11 titulares, y de la jornada que toca", () => {
  const oficial = leerPagina(pagina(ONCE, [12]));
  assert.deepEqual([oficial.confirmado, oficial.jugadores.length, oficial.jugadores[11].prob], [true, 12, 0]);
  // «d» no está ni convocado.
  assert.deepEqual(confirmar(oficial, 18, { a: "1", b: "12", d: "99" }), { a: 1, b: 0, d: 0 });
  assert.equal(confirmar(oficial, 19, { a: "1" }), null);
  // Ni un once probable muy claro ni uno confirmado a medias valen.
  const probable = leerPagina(pagina(ONCE, [12], "probable"));
  assert.equal(probable.confirmado, false);
  assert.equal(confirmar(probable, 18, { a: "1" }), null);
  assert.equal(leerPagina(pagina(ONCE.slice(1), [12])).confirmado, false);
  // La página de un partido lo dice con palabras.
  const partido = leerPagina(ONCE.map((i) => ficha(i, "Titular")).join("") + ficha(12, "Suplente"));
  assert.deepEqual([partido.confirmado, partido.jugadores[0].prob, partido.jugadores[11].prob], [true, 1, 0]);
});

test("onces: se mira desde 75 minutos antes, cada 5, hasta que son oficiales", () => {
  const proxima = { jornada: 18, empieza: EMPIEZA };
  const faltan = (n: number | null) => n === null ? null : (EMPIEZA - n) / MIN;
  assert.equal(faltan(proximaMirada(proxima, undefined)), 75);
  assert.equal(faltan(proximaMirada(proxima, { jornada: 17, en: 0, listo: true })), 75);
  assert.equal(faltan(proximaMirada(proxima, { jornada: 18, en: EMPIEZA - 60 * MIN })), 55);
  assert.equal(proximaMirada(proxima, { jornada: 18, en: EMPIEZA - 60 * MIN, listo: true }), null);
  assert.equal(proximaMirada(proxima, { jornada: 18, en: EMPIEZA - 10 * MIN }), null); // ya no da tiempo
  assert.equal(proximaMirada(null, undefined), null);
});

const POS: Record<string, string> = { P: "Portero", D: "Defensa", C: "Centrocampista", F: "Delantero" };
/** «D5» hace 5 puntos de titular. C7 y C4 abren la jornada; los demás juegan después. */
function liga(saldo = 1) {
  const ids = ["P5", "D5", "D5.1", "D5.2", "C7", "C5", "C5.1", "C4", "F5", "F5.1", "F5.2"];
  const proximo = (fecha: number, rival: string, casa: boolean) => [{ jornada: 18, fecha: new Date(fecha).toISOString(), rival, casa, defensa: 1, ataque: 1 }];
  const partidos = {
    actualizadoEn: "", inicios: { 18: new Date(EMPIEZA).toISOString() },
    titulares: { Portero: 5, Defensa: 5, Centrocampista: 5, Delantero: 5 },
    clubes: {
      1: { nombre: "Rayo Vallecano", proximos: proximo(EMPIEZA, "Atlético de Madrid", true) },
      2: { nombre: "Atlético de Madrid", proximos: proximo(EMPIEZA, "Rayo Vallecano", false) },
      3: { nombre: "Getafe CF", proximos: proximo(EMPIEZA + 200 * MIN, "Otro", true) },
    },
    jugadores: Object.fromEntries(ids.map((id) => [id, { club: id === "C7" ? "1" : id === "C4" ? "2" : "3", estado: "ok" }])),
    historial: Object.fromEntries(ids.map((id) => [id, { nombre: id, puntos: Array(17).fill(parseInt(id.slice(1))), minutos: Array(17).fill(90) }])),
  } as unknown as Partidos;
  const jugadores = (c: string) => Object.fromEntries(ids.filter((id) => partidos.jugadores[id].club === c).map((id) => [id, 0.8]));
  const onces: FicheroAlineaciones = { actualizadoEn: "", clubes: Object.fromEntries(["1", "2", "3"].map((c) => [c, { jornada: 18, jugadores: jugadores(c) }])) };
  const datos = {
    liga: "L", miEquipo: { id: "Y", saldo }, funciones: { capitan: true, banquillo: false, entrenador: false, formaciones: false },
    jugadores: ids.map((id) => ({ id, nombre: id, posicion: POS[id[0]], club: "", estado: "ok", equipoId: "Y" })),
  } as unknown as DatosLiga;
  return { datos, partidos, onces };
}

test("onces: dice quién sale, quién no y qué cambiar", () => {
  const { datos, partidos, onces } = liga();
  // Con 4 centrocampistas y 3 delanteros sobra uno: sin C7 entra C4 y cambia el once.
  datos.jugadores.push({ ...datos.jugadores[7], id: "C3", nombre: "C3" });
  partidos.jugadores.C3 = partidos.jugadores.C5;
  partidos.historial!.C3 = { nombre: "C3", puntos: Array(17).fill(3), minutos: Array(17).fill(90) };
  onces.clubes["3"].jugadores.C3 = 0.8;
  const m = mensajeOnces(datos, partidos, onces, { 1: { C7: 0 }, 2: { C4: 1 } }, AHORA)!;
  assert.match(m, /^📋 Onces oficiales: Rayo – Atlético\n/);
  assert.match(m, /❌ C7: no es titular\n✅ C4: titular/);
  assert.match(m, /Cambia el once sugerido:\nEntra C3\nSale C7\n/);
  assert.match(m, /Once sugerido para la J18 \(3-4-3, unos \d+ puntos\):\nP5\n/);
  assert.match(m, /La jornada empieza en 55 min/);
  assert.doesNotMatch(m, /negativo|Compruébalo/);
});

test("onces: sin confirmar lo dice, y avisa del saldo negativo", () => {
  const { datos, partidos, onces } = liga(-5);
  const m = mensajeOnces(datos, partidos, onces, {}, AHORA)!;
  assert.match(m, /^⏰ Rayo – Atlético: aún no veo los onces oficiales\n/);
  assert.match(m, /❔ C7: sin confirmar \(80 %\)/);
  assert.match(m, /futbolfantasy\.com/);
  assert.match(m, /Estás en negativo/);
  assert.doesNotMatch(m, /no cambia|Cambia/);
  const medias = mensajeOnces(datos, partidos, onces, { 1: { C7: 1 } }, AHORA)!;
  assert.match(medias, /✅ C7: titular\n❔ C4/);
  assert.match(medias, /El once sugerido no cambia\./);
});

test("onces: sin nadie en el primer partido no se escribe", () => {
  const { datos, partidos, onces } = liga();
  datos.jugadores = datos.jugadores.filter((j) => !["C7", "C4"].includes(j.id));
  assert.equal(mensajeOnces(datos, partidos, onces, {}, AHORA), null);
});

test("onces: lo oficial sustituye solo a esos clubes", () => {
  const { onces } = liga();
  const r = conConfirmados(onces, 18, { 1: { C7: 0 } });
  assert.deepEqual([r.clubes["1"].jugadores, r.clubes["2"]], [{ C7: 0 }, onces.clubes["2"]]);
});
