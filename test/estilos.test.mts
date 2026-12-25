import assert from "node:assert/strict";
import { test } from "node:test";
import type { EnPeligro } from "../lib/blindajes.ts";
import { comparar } from "../lib/estilos.ts";
import type { DatosLiga } from "../worker/src/laliga.ts";

const datos = {
  equipos: [{ id: "R", nombre: "Rápido" }, { id: "L", nombre: "Lento" }],
  rapidez: { R: { robos: 30, en5min: 7, enHora: 8, mediana: 4 }, L: { robos: 30, en5min: 0, enHora: 1, mediana: 90 } },
} as unknown as DatosLiga;
const peligro = (nombre: string, perdida: number, quien: string): EnPeligro =>
  ({ robo: { jugador: { nombre } }, desde: 0, perdida: perdida * M, pagadores: { seguro: [quien], quiza: [] } }) as unknown as EnPeligro;
const M = 1e6;
const compra = (precio: number, meta: number) => ({ precio: precio * M, meta: meta * M });
const ver = (sinProteger: EnPeligro[], x: Partial<Parameters<typeof comparar>[0]> = {}) =>
  comparar({ datos, compras: [compra(10, 14), compra(10, 11), compra(10, 9)], hueco: 20 * M, sinProteger, hayTiempo: true, ...x });

test("riesgo: compara lo que daría la deuda con lo que pueden quitarte", () => {
  assert.deepEqual([ver([]).gana / M, ver([]).conviene], [5, "agresivo"]);
  assert.equal(ver([], { hueco: 10 * M }).gana / M, 4); // primero la que más rinde
  assert.equal(ver([], { compras: [] }).conviene, "equilibrado");
  assert.equal(ver([peligro("Olmo", 8, "L")], { hueco: -5 * M }).conviene, "prudente");
  // El mismo jugador, según quién pueda quitártelo.
  const lento = ver([peligro("Olmo", 8, "L")]);
  const rapido = ver([peligro("Olmo", 8, "R")]);
  assert.deepEqual([lento.arriesga / M, lento.conviene, lento.rapidos], [4, "equilibrado", []]);
  assert.deepEqual([rapido.arriesga / M, rapido.conviene, rapido.rapidos, rapido.expuestos], [8, "prudente", ["Rápido"], ["Olmo"]]);
});

test("riesgo: sin otra ronda de ofertas antes de la jornada, nada de deuda", () => {
  const r = ver([], { hayTiempo: false });
  assert.deepEqual([r.gana, r.conviene], [0, "prudente"]);
});
