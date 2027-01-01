import assert from "node:assert/strict";
import { test } from "node:test";
import { alineacionesDe, type Partidos } from "../lib/inteligencia.ts";
import { caduca, emparejar, leerPagina } from "../scripts/alineaciones.mjs";

const ficha = (id: number, prob: string, valor: number, puntos: number, enlace: string, cambio = 0) =>
  `<div class="jugador_${id} tipo_campo campo" data-index="1">\n<a class="camiseta " data-totalGoles="1" data-probabilidad="${prob}" data-valor-laliga-fantasy="${valor}" data-valor-diff-laliga-fantasy="${cambio}" data-puntos-totales-laliga-fantasy="${puntos}" href="${enlace}">x</a>`;
const enlace = (n: string) => `https://www.futbolfantasy.com/jugadores/${n}/laliga-26-27`;

test("alineaciones: se leen de la página y se emparejan por valor, puntos o nombre", () => {
  const html =
    `<span class="jornada">18</span>` +
    ficha(1, "90%", 25_833_481, 78, enlace("leandro-cabrera")) +
    ficha(2, "40%", 5_000_000, 30, "#") + // comparte sitio con otro: la página no enlaza su ficha
    ficha(3, "20%", 160_000, 3, enlace("juan-perez")) +
    ficha(4, "70%", 9_100_000, 50, enlace("otro-jugador"), 100_000) + // LaLiga aún enseña el valor de ayer
    ficha(5, "10%", 160_000, 9, enlace("desconocido")) +
    `<div class="jugador_1 lesionado">sin ficha</div>`;
  const { jornada, jugadores } = leerPagina(html);
  assert.deepEqual([jornada, jugadores.length, jugadores[0].nombre], [18, 5, "leandro cabrera"]);
  const j = (id: string, nombre: string, valor: number, puntos: number) => ({ id, nombre, valor, puntos });
  const { prob, ids, sin } = emparejar(jugadores, [
    j("c", "Cabrera", 25_833_481, 78), j("d", "Sin Enlace", 5_000_000, 31), j("p", "J. Pérez", 160_000, 3),
    j("q", "Gómez", 160_000, 0), j("o", "Xavi", 9_000_000, 50),
  ]);
  assert.deepEqual(prob, { c: 0.9, d: 0.4, p: 0.2, o: 0.7 });
  assert.deepEqual(ids, { c: "1", d: "2", p: "3", o: "4" });
  assert.deepEqual(sin, ["desconocido"]);
});

test("alineaciones: cuanto más cerca el partido, más a menudo se releen", () => {
  const H = 3_600_000;
  assert.deepEqual([1, 24, 100].map((h) => caduca(h * H) / H), [0.4, 6, 24]);
});

test("alineaciones: el once de la jornada ya jugada no vale para la siguiente", () => {
  const ahora = Date.parse("2026-12-24T12:00:00Z");
  const partido = (jornada: number, fecha: string) => ({ jornada, fecha, rival: "", casa: true, defensa: 1, ataque: 1 });
  const partidos = {
    clubes: { 1: { nombre: "Uno", proximos: [partido(18, "2026-12-23T12:00:00Z"), partido(19, "2026-12-30T12:00:00Z")] }, 2: { nombre: "Dos", proximos: [partido(18, "2026-12-26T12:00:00Z")] } },
  } as unknown as Partidos;
  const f = { actualizadoEn: "x", clubes: { 1: { jornada: 18, jugadores: { a: 1 } }, 2: { jornada: 18, jugadores: { b: 0.5 } } } };
  assert.deepEqual(alineacionesDe(f, partidos, ahora)!.jugadores, { b: 0.5 });
  assert.equal(alineacionesDe(null, partidos, ahora), null);
});
