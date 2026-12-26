import assert from "node:assert/strict";
import { test } from "node:test";
import { aperturas, defensasListas, mensajeDefensas, mensajeRobos, robosListos } from "../worker/src/alertas.ts";
import type { DatosLiga, JugadorLiga } from "../worker/src/laliga.ts";
import type { Proyecciones } from "../lib/robos.ts";

const AHORA = Date.parse("2026-12-10T10:00:00Z");
const MIN = 60_000;
const HORA = 60 * MIN;
const M = 1e6;
const iso = (ms: number) => new Date(AHORA + ms).toISOString();
const jugador = (id: string, x: Partial<JugadorLiga> = {}) =>
  ({
    id, nombre: `J${id}`, posicion: "Defensa", club: null, estado: "ok", equipoId: "R", valor: 10 * M,
    clausula: 11 * M, bloqueadaHasta: iso(5 * MIN), blindadoHasta: null, puntos: null, media: null, ...x,
  }) as JugadorLiga;
const datos = (jugadores: JugadorLiga[], disponible: number | null = 50 * M, empieza = iso(100 * HORA)) =>
  ({
    equipos: [{ id: "R", nombre: "Rival" }], jugadores, semana: { numero: 1, enJuego: false, empieza, cierra: null },
    miEquipo: { id: "YO", saldo: disponible, disponible },
  }) as unknown as DatosLiga;
const modelo = { bordes: [], grupos: [{ casos: 1, mediana: 1.2, maximos: [1.2] }] };
const proy = {
  valorMinimo: M, modelos: { "7": modelo, "14": modelo, "30": modelo },
  jugadores: Object.fromEntries(["a", "b"].map((id) => [id, { valores: [9 * M, 10 * M] }])),
} as unknown as Proyecciones;
const listos = (d: DatosLiga) => robosListos(aperturas(d, 0, AHORA), d, proy).map((r) => r.jugador.id);

test("solo avisa de robos rentables, pagables, de rivales y que jueguen", () => {
  assert.deepEqual(listos(datos([jugador("a"), jugador("b", { clausula: 10.5 * M })])), ["b", "a"]);
  // En 7 días valdrá 12, y vendido a LaLiga se cobrarían 12,6.
  assert.deepEqual(listos(datos([jugador("a", { clausula: 12.5 * M })])), ["a"]);
  assert.deepEqual(listos(datos([jugador("a", { clausula: 12.7 * M })])), []);
  assert.deepEqual(listos(datos([jugador("a")], 10 * M)), []);
  assert.deepEqual(listos(datos([jugador("a")], -72 * M)), []);
  assert.deepEqual(listos(datos([jugador("a", { estado: "injured" })])), []);
  assert.deepEqual(listos(datos([jugador("a", { equipoId: "YO" })])), []);
  assert.deepEqual(listos(datos([jugador("a", { bloqueadaHasta: null })])), []); // ya abierta
});

test("en las 24 horas antes de la jornada, la apertura es cuando empieza", () => {
  const abre = (j: JugadorLiga, empieza: number) =>
    aperturas(datos([j], null, iso(empieza)), 0, AHORA).map((a) => a.abre - AHORA);
  assert.deepEqual(abre(jugador("a"), 3 * HORA), [3 * HORA]);
  assert.deepEqual(abre(jugador("a", { bloqueadaHasta: null }), 3 * HORA), [3 * HORA]);
  assert.deepEqual(abre(jugador("a", { bloqueadaHasta: iso(80 * HORA) }), 100 * HORA), [100 * HORA]);
  assert.deepEqual(abre(jugador("a"), 100 * HORA), [5 * MIN]);
});

test("el mensaje dice cuánto falta y avisa si no se conoce el saldo", () => {
  const d = datos([jugador("a")], null);
  const texto = mensajeRobos(robosListos(aperturas(d, 0, AHORA), d, proy), d, AHORA);
  assert.match(texto, /Ja \(Rival\), en 5 min/);
  assert.match(texto, /Cláusula 11,0 M€ · valor 10,0 M€ · vendido en 7 días, unos 12,6 M€ \(\+1,6 M€\)/);
  assert.match(texto, /comprueba si te llega/);
});

test("avisa de los tuyos que un rival querría pagar, y de si te quedan blindajes", () => {
  const mio = (x: Partial<JugadorLiga> = {}) => jugador("a", { equipoId: "YO", clausula: 10.5 * M, ...x });
  const con = (j: JugadorLiga, usados = 0, saldo = 50 * M, empieza?: string) => {
    const d = { ...datos([j], saldo, empieza), blindajes: { horas: 48, usados: { YO: usados } } } as DatosLiga;
    const lista = defensasListas(aperturas(d, 0, AHORA), d, proy, AHORA);
    return lista.length ? mensajeDefensas(lista, d, AHORA) : "";
  };
  assert.match(con(mio()), /Ja, en 5 min: blíndalo en cuanto se abra\nCláusula 10,5 M€ · en 14 días 12,0 M€\n\nTe quedan 2 blindajes/);
  assert.match(con(mio(), 2, -80 * M), /en 5 min\n[^]*No te quedan blindajes esta jornada\. En negativo no puedes subir la cláusula/);
  assert.equal(con(mio({ clausula: 13 * M })), ""); // a nadie le sale rentable
  assert.match(con(mio({ bloqueadaHasta: null }), 1, 0, iso(5 * MIN)), /blíndalo ya\n[^]*queda 1 blindaje/); // empieza la jornada
});
