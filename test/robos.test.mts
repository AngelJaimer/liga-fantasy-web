import assert from "node:assert/strict";
import { test } from "node:test";
import { abreEn, buscarRobos, cuentaAtras, evaluarRobo, textoRestante, ventanaCerradaHasta } from "../lib/robos.ts";
import type { Filtros, Proyecciones } from "../lib/robos.ts";
import type { DatosLiga, JugadorLiga } from "../worker/src/laliga.ts";

const AHORA = Date.parse("2026-12-24T12:00:00Z");
const enHoras = (h: number) => new Date(AHORA + h * 3_600_000).toISOString();
const jugador = (id: string, x: Partial<JugadorLiga> = {}): JugadorLiga => ({
  id, nombre: id, posicion: "Defensa", club: null, estado: "ok", equipoId: "T2", valor: 10e6,
  clausula: 11e6, bloqueadaHasta: null, blindadoHasta: null, puntos: 0, media: 0, ...x,
});
// Dos grupos: los que bajan (máximo 1.00) y los que suben (máximos 1.00 … 2.00).
const modelo = {
  bordes: [0],
  grupos: [
    { casos: 50, mediana: 0.9, maximos: Array(101).fill(1) },
    { casos: 60, mediana: 1.3, maximos: Array.from({ length: 101 }, (_, i) => 1 + i / 100) },
  ],
};
const tendencia = (valores: number[]) => ({
  hasta: "2026-12-24", valores, max: [1, ""] as [number, string], min: [1, ""] as [number, string],
});
const p: Proyecciones = {
  actualizadoEn: "", valorMinimo: 1e6, modelos: { "14": modelo, "30": modelo },
  jugadores: { sube: tendencia([9e6, 10e6]), baja: tendencia([11e6, 10e6]) },
};
const filtros: Filtros = { miEquipo: "T1", posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null, orden: "prob" };
const datos = (jugadores: JugadorLiga[]): DatosLiga => ({ liga: "", actualizadoEn: "", semana: null, equipos: [], jugadores });

test("la probabilidad sale de los casos parecidos", () => {
  const sube = evaluarRobo(jugador("sube", { clausula: 15e6 }), p)!;
  assert.ok(Math.abs(sube.prob30! - 0.5) < 0.02);
  assert.equal(sube.proyeccion30, 13e6);
  assert.equal(evaluarRobo(jugador("baja"), p)!.prob30, 0);
});

test("cláusula por debajo del valor: ya está recuperada, aunque no haya tendencia", () => {
  assert.equal(evaluarRobo(jugador("nuevo", { clausula: 9e6 }), null)!.prob30, 1);
});

test("sin tendencia o por debajo del mínimo no se inventa una probabilidad", () => {
  assert.equal(evaluarRobo(jugador("nuevo"), p)!.prob30, null);
  assert.equal(evaluarRobo(jugador("sube", { valor: 5e5, clausula: 1e6 }), p)!.prob30, null);
  assert.equal(evaluarRobo(jugador("sube", { clausula: null }), p), null);
});

test("los filtros quitan a los míos, lo caro, lo improbable y lo que tarda en abrir", () => {
  const d = datos([
    jugador("mio", { equipoId: "T1" }),
    jugador("baja"),
    jugador("sube"),
    jugador("caro", { clausula: 90e6 }),
    jugador("tarde", { bloqueadaHasta: enHoras(100) }),
  ]);
  const ids = (f: Partial<Filtros>) => buscarRobos(d, p, { ...filtros, ...f }, AHORA).map((r) => r.jugador.id);
  assert.deepEqual(ids({}).slice(0, 2), ["sube", "baja"]);
  assert.ok(!ids({}).includes("mio"));
  assert.ok(!ids({ clausulaMax: 20e6 }).includes("caro"));
  assert.deepEqual(ids({ probMin: 0.5 }), ["sube"]);
  assert.ok(!ids({ abreEnDias: 0 }).includes("tarde"));
  assert.ok(ids({ abreEnDias: 7 }).includes("tarde"));
});

test("el blindaje retrasa la apertura y la cuenta atrás va por orden", () => {
  const a = jugador("a", { bloqueadaHasta: enHoras(2), blindadoHasta: enHoras(20) });
  assert.equal(abreEn(a, AHORA), AHORA + 20 * 3_600_000);
  assert.equal(abreEn(jugador("z", { bloqueadaHasta: enHoras(-1) }), AHORA), 0);
  const d = datos([a, jugador("b", { bloqueadaHasta: enHoras(5) }), jugador("libre")]);
  assert.deepEqual(cuentaAtras(d, AHORA).map((x) => x.jugador.id), ["b", "a"]);
});

test("ventana cerrada solo en las 24 h previas a la jornada", () => {
  const semana = (h: number) => ({ numero: 1, enJuego: false, empieza: enHoras(h) });
  assert.equal(ventanaCerradaHasta(semana(23), AHORA), AHORA + 23 * 3_600_000);
  assert.equal(ventanaCerradaHasta(semana(25), AHORA), null);
  assert.equal(ventanaCerradaHasta(semana(-1), AHORA), null);
});

test("texto de la cuenta atrás", () => {
  assert.equal(textoRestante(26 * 3_600_000), "1 d 2 h");
  assert.equal(textoRestante(90 * 60_000), "1 h 30 min");
  assert.equal(textoRestante(30_000), "1 min");
});
