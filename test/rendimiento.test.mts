import assert from "node:assert/strict";
import test from "node:test";
import { clubCorto, corto } from "../lib/formato.ts";
import { adelantadosDe, rendimientoDe } from "../lib/rendimiento.ts";

const ahora = Date.parse("2026-12-26T12:00:00Z");
const dia = (n: number) => new Date(ahora + n * 86_400_000).toISOString();
const partidos = (extra: object = {}) =>
  ({
    actualizadoEn: dia(0),
    inicios: { 1: dia(-40), 2: dia(-30), 3: dia(-20), 4: dia(-12), 5: dia(-5), 6: dia(7), 9: dia(30) },
    historial: {
      // La 9 está adelantada: suma en el total, pero no es de las últimas.
      a: { nombre: "A", puntos: [3, 12, null, -1, 7, null, null, null, 4] },
      mister: { nombre: "M", puntos: [2, 2, 2, 2, 2] },
      nuevo: { nombre: "N", puntos: [] },
    },
    mediaLiga: 3,
    clubes: { 1: { nombre: "Real Betis", proximos: [{ jornada: 5, fecha: dia(-5), rival: "Celta" }, { jornada: 6, fecha: dia(7), rival: "Getafe CF" }] } },
    jugadores: { a: { club: "1", amarillas: 4 }, nuevo: { club: "1" } },
    ...extra,
  }) as never;
const onces = { actualizadoEn: dia(0), jugadores: { a: 0.9 } };

test("rendimiento: total, últimas cuatro jornadas, amarillas y próximo rival", () => {
  const r = rendimientoDe("a", partidos(), onces, ahora)!;
  assert.equal(r.total, 25);
  assert.deepEqual(r.ultimas.map((x) => [x.jornada, x.puntos]), [[2, 12], [3, null], [4, -1], [5, 7]]);
  assert.deepEqual([r.amarillas, r.apercibido, r.titular, r.rival], [4, true, 0.9, "Getafe CF"]);
  assert.deepEqual(r.adelantados, [{ jornada: 9, puntos: 4, fecha: Date.parse(dia(30)) }]);
});

test("adelantados: solo las jornadas que no han llegado, aunque falte su fecha", () => {
  const p = { inicios: { 5: dia(-5), 6: dia(7) }, historial: { a: { nombre: "A", puntos: [1, null, null, null, 2, null, null, 14] } } };
  assert.deepEqual(adelantadosDe("a", p, ahora), [{ jornada: 8, puntos: 14, fecha: null }]);
  assert.deepEqual(adelantadosDe("a", { ...p, inicios: {} }, ahora), []); // sin calendario no se sabe
  assert.deepEqual(adelantadosDe("b", p, ahora), []);
});

test("rendimiento: a medias de jornada, no jugar aún no cuenta como no haber jugado", () => {
  const p = (puntos: (number | null)[]) =>
    partidos({ inicios: { 4: dia(-12), 5: dia(-1) }, historial: { a: { nombre: "A", puntos } } });
  const jornadas = (puntos: (number | null)[]) => rendimientoDe("a", p(puntos), null, ahora)!.ultimas.map((x) => x.jornada);
  assert.deepEqual(jornadas([null, null, null, 2]), [4]);
  assert.deepEqual(jornadas([null, null, null, 2, 8]), [4, 5]);
});

test("rendimiento: entrenadores, recién llegados y datos sin tarjetas", () => {
  const m = rendimientoDe("mister", partidos(), onces, ahora)!;
  assert.deepEqual([m.total, m.amarillas, m.apercibido, "titular" in m, m.rival], [10, null, false, false, null]);
  const n = rendimientoDe("nuevo", partidos(), onces, ahora)!;
  assert.deepEqual([n.total, n.amarillas, n.apercibido, n.titular], [null, null, false, null]);
  assert.ok(!("titular" in rendimientoDe("a", partidos(), null, ahora)!)); // aún sin leer
  assert.equal(rendimientoDe("nadie", partidos(), onces, ahora), null);
  assert.equal(rendimientoDe("a", null, onces, ahora), null);
});

test("nombres de club cortos e importes en la misma unidad", () => {
  const casos = {
    "Real Betis": "Betis", "Atlético de Madrid": "Atlético", "Athletic Club": "Athletic", "RCD Espanyol": "Espanyol", "Getafe CF": "Getafe",
    "C.A. Osasuna": "Osasuna", "Real Madrid": "Real Madrid", "Real Sociedad": "Real Sociedad", "Real Valladolid CF": "Valladolid",
    "Deportivo Alavés": "Alavés", "RC Deportivo": "Deportivo", "R. Racing Club": "Racing", "Rayo Vallecano": "Rayo", "FC Barcelona": "Barcelona", Celta: "Celta",
  };
  for (const [largo, breve] of Object.entries(casos)) assert.equal(clubCorto(largo), breve);
  assert.deepEqual([corto(48_100_127), corto(773_168), corto(-134_370), corto(1), corto(null)].map((t) => t.replace(/\s/g, " ")), ["48,10 M€", "0,77 M€", "-0,13 M€", "1 €", "—"]);
});
