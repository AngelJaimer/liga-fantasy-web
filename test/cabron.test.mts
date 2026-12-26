import assert from "node:assert/strict";
import { test } from "node:test";
import { alineables, planearCabronada } from "../lib/cabron.ts";
import type { Alineaciones } from "../lib/inteligencia.ts";
import type { DatosLiga, JugadorLiga } from "../worker/src/laliga.ts";

const AHORA = Date.parse("2026-12-26T12:00:00Z");
const enDias = (d: number) => new Date(AHORA + d * 86_400_000).toISOString();
const LINEAS = ["Portero", "Defensa", "Centrocampista", "Delantero"];
/** Plantilla con esos jugadores por línea: el n.º i de cada una cuesta (i + 1) M€. */
const plantilla = (equipoId: string, n: number[], x: (id: string) => Partial<JugadorLiga> = () => ({})): JugadorLiga[] =>
  n.flatMap((cuantos, l) =>
    Array.from({ length: cuantos }, (_, i) => {
      const id = `${equipoId}${LINEAS[l][0]}${i}`;
      return { id, nombre: id, posicion: LINEAS[l], club: null, estado: "ok", equipoId, valor: (i + 1) * 1e6, clausula: (i + 1) * 1e6, bloqueadaHasta: null, blindadoHasta: null, puntos: 0, media: 0, ...x(id) };
    })
  );
const plan = (jugadores: JugadorLiga[], x: Partial<DatosLiga> = {}, alineaciones: Alineaciones | null = null) =>
  planearCabronada({
    datos: {
      liga: "", actualizadoEn: "", semana: { numero: 18, enJuego: false, empieza: enDias(7), cierra: enDias(10) },
      equipos: [["Y", 1000], ["R", 1100], ["S", 1300], ["T", 950]].map(([id, puntos], i) => ({ id: String(id), nombre: String(id), puntos: Number(puntos), posicion: i })),
      jugadores, mercado: [], miEquipo: null, saldos: null, masFormaciones: false, ...x,
    },
    miEquipo: "Y", proy: null, partidos: null, alineaciones, ahora: AHORA,
  })!;
const golpes = (js: JugadorLiga[], x?: Partial<DatosLiga>, al?: Alineaciones) =>
  plan(js, x, al).objetivos.flatMap((o) => o.golpes.map((g) => [g.tipo, g.quitar.map((v) => v.jugador.id).join("+"), g.quedan]));

test("formaciones: las premium admiten dos medios o ningún delantero", () => {
  assert.equal(alineables([1, 5, 5, 3], false), 11);
  assert.deepEqual([alineables([1, 4, 2, 4], false), alineables([1, 4, 2, 4], true)], [10, 11]);
  assert.deepEqual([alineables([1, 4, 6, 0], false), alineables([1, 4, 6, 0], true)], [10, 11]);
  assert.deepEqual([alineables([0, 5, 5, 5], true), alineables([2, 2, 6, 5], true)], [10, 10]);
});

test("anula: el portero único, o el defensa más barato si solo tiene tres", () => {
  assert.deepEqual(golpes(plantilla("R", [1, 6, 6, 4])), [["anula", "RP0", 10]]);
  assert.deepEqual(golpes(plantilla("R", [3, 3, 6, 4])), [["anula", "RD0", 10]]);
  assert.deepEqual(golpes(plantilla("R", [3, 6, 6, 5])), [["anula", "RP0+RP1+RP2", 10]]);
  // Con premium valen dos medios: hay que quitarle uno más.
  assert.deepEqual([golpes(plantilla("R", [4, 6, 3, 5]))[0][1], golpes(plantilla("R", [4, 6, 3, 5]), { masFormaciones: true })[0][1]], ["RC0", "RC0+RC1"]);
});

test("anula: ofrece el más barato y el que pide menos robos", () => {
  const caro = plantilla("R", [1, 4, 6, 4], (id) => (id === "RP0" ? { clausula: 50e6 } : {}));
  assert.deepEqual(golpes(caro), [["anula", "RD0+RD1", 10], ["anula", "RP0", 10]]);
});

test("cojo: si el once legal incluiría a lesionados, sancionados o suplentes", () => {
  const dosPorteros = plantilla("R", [2, 6, 6, 5], (id) => (id === "RP1" ? { estado: "injured" } : {}));
  // Quitarle al sano lo obliga a alinear al lesionado; quitarle los dos lo deja a cero.
  assert.deepEqual(golpes(dosPorteros), [["anula", "RP0+RP1", 10], ["cojo", "RP0", 10]]);
  const suplente = golpes(plantilla("R", [2, 6, 6, 5]), {}, { actualizadoEn: "", jugadores: { RP1: 0.05 } } as unknown as Alineaciones);
  assert.deepEqual(suplente.at(-1), ["cojo", "RP0", 10]);
});

test("solo cuenta con quien se puede quitar antes del cierre", () => {
  const con = (x: Partial<JugadorLiga>) => golpes(plantilla("R", [1, 6, 6, 5], (id) => (id === "RP0" ? x : {})));
  assert.equal(con({ bloqueadaHasta: enDias(5) })[0][1], "RP0");
  assert.deepEqual(con({ bloqueadaHasta: enDias(6.5) }), []); // se abre con las cláusulas cerradas
  assert.deepEqual(con({ blindadoHasta: enDias(6.2) }), []);
  assert.deepEqual(con({ clausula: null }), []);
  const cerradas = plan(plantilla("R", [1, 6, 6, 5]), { semana: { numero: 18, enJuego: false, empieza: enDias(0.5), cierra: null } });
  assert.deepEqual([cerradas.cerradas, cerradas.objetivos.flatMap((o) => o.golpes)], [true, []]);
});

test("primero los que van justo por delante; a los que nada les hace daño, aparte", () => {
  const r = plan([...plantilla("R", [1, 6, 6, 5]), ...plantilla("S", [1, 6, 6, 5]), ...plantilla("T", [5, 8, 8, 6]), ...plantilla("Y", [1, 3, 3, 1])]);
  assert.deepEqual([r.objetivos.map((o) => o.equipo.id), r.aSalvo.map((e) => e.id)], [["R", "S"], ["T"]]);
  assert.deepEqual(r.objetivos.map((o) => o.ventaja), [100, 300]);
  const ya = plan(plantilla("R", [1, 2, 6, 5])).objetivos[0];
  assert.deepEqual([ya.yaSinOnce, ya.golpes], [true, []]);
});
