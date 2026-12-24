import assert from "node:assert/strict";
import { test } from "node:test";
import { calcularPremios } from "../worker/src/premios.ts";
import { jornadasCerradas } from "../worker/src/laliga.ts";

const equipo = (id: string, puntos: number, posicion: number) => ({ id, nombre: id, puntos, posicion });
const fila = (a: number, b: number) => [{ equipoId: "A", puntos: a }, { equipoId: "B", puntos: b }];
const de = (p: ReturnType<typeof calcularPremios>, n: string) => p.equipos.find((e) => e.nombre === n)!;

test("jornada, reto 77 solo la primera vez y mejor puntuación", () => {
  const p = calcularPremios([equipo("A", 227, 1), equipo("B", 197, 2)], { 1: fila(50, 40), 2: fila(77, 80), 3: fila(100, 77) }, 3);
  assert.deepEqual(de(p, "A").jornadas, [1, 3]);
  assert.equal(de(p, "A").reto77, 2);
  assert.equal(de(p, "B").reto77, null);
  assert.deepEqual(de(p, "A").mejorPuntuacion, [3]);
  assert.equal(de(p, "A").total, 4 + 5 + 10);
  assert.equal(de(p, "B").total, 2);
  assert.equal(de(p, "A").puestoFinal, null);
  assert.equal(p.cuadra, true);
});

test("en un empate cobran los dos", () => {
  const p = calcularPremios([equipo("A", 60, 1), equipo("B", 60, 2)], { 1: fila(60, 60) }, 1);
  assert.deepEqual(p.equipos.map((e) => e.total), [12, 12]);
});

test("avisa de lo que falta y de lo que no cuadra", () => {
  const p = calcularPremios([equipo("A", 999, 1), equipo("B", 40, 2)], { 1: fila(50, 40) }, 2);
  assert.deepEqual(p.faltan, [2]);
  assert.equal(p.cuadra, false);
});

test("el puesto final solo se paga con las 38 jornadas cerradas", () => {
  const todas = Object.fromEntries(Array.from({ length: 38 }, (_, i) => [i + 1, fila(2, 1)]));
  const p = calcularPremios([equipo("A", 76, 1), equipo("B", 38, 2)], todas, 38);
  assert.equal(de(p, "A").eurPuestoFinal, 60);
  assert.equal(de(p, "B").eurPuestoFinal, 30);
});

test("jornadas cerradas: la actual no cuenta hasta que cierra", () => {
  const ahora = Date.parse("2027-01-05T12:00:00Z");
  const semana = (enJuego: boolean, cierra: string) => ({ numero: 18, enJuego, empieza: null, cierra });
  assert.equal(jornadasCerradas(semana(false, "2027-01-06T00:00:00Z"), ahora), 17);
  assert.equal(jornadasCerradas(semana(true, "2027-01-05T00:00:00Z"), ahora), 17);
  assert.equal(jornadasCerradas(semana(false, "2027-01-05T00:00:00Z"), ahora), 18);
});
