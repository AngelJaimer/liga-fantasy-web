import assert from "node:assert/strict";
import { test } from "node:test";
import {
  riesgoDePerder, abreEn, buscarRobos, cuentaAtras, evaluarMercado, evaluarRobo, margen, margenMaximo, precioDe, soloSeguros, textoRestante, ventanaCerradaHasta } from "../lib/robos.ts";
import type { Filtros, Proyecciones } from "../lib/robos.ts";
import type { DatosLiga, EnMercado, JugadorLiga } from "../worker/src/laliga.ts";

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
const modelo7 = { ...modelo, grupos: modelo.grupos.map((g) => ({ ...g, mediana: 1.1, maximos: Array(101).fill(1) })) };
const tendencia = (valores: number[]) => ({
  hasta: "2026-12-24", valores, max: [1, ""] as [number, string], min: [1, ""] as [number, string],
});
const p: Proyecciones = {
  actualizadoEn: "", valorMinimo: 1e6, modelos: { "7": modelo7, "14": modelo, "30": modelo },
  jugadores: { sube: tendencia([9e6, 10e6]), baja: tendencia([11e6, 10e6]) },
};
const filtros: Filtros = { miEquipo: "T1", equipoId: "", nombre: "", posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null, orden: "prob" };
const datos = (jugadores: JugadorLiga[]): DatosLiga => ({ liga: "", actualizadoEn: "", semana: null, equipos: [], jugadores, mercado: null, miEquipo: null });

test("la probabilidad sale de los casos parecidos", () => {
  const sube = evaluarRobo(jugador("sube", { clausula: 15e6 }), p)!;
  assert.ok(Math.abs(sube.prob14! - 0.5) < 0.02);
  assert.equal(sube.prob7, 0);
  assert.deepEqual(sube.proyeccion, { 7: 11e6, 14: 13e6, 30: 13e6 });
  assert.equal(evaluarRobo(jugador("baja"), p)!.prob14, 0);
});

test("cláusula por debajo del valor: ya está recuperada, aunque no haya tendencia", () => {
  assert.equal(evaluarRobo(jugador("nuevo", { clausula: 9e6 }), null)!.prob14, 1);
});

test("sin tendencia o por debajo del mínimo no se inventa una probabilidad", () => {
  assert.equal(evaluarRobo(jugador("nuevo"), p)!.prob14, null);
  assert.equal(evaluarRobo(jugador("sube", { valor: 5e5, clausula: 1e6 }), p)!.prob14, null);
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

test("robos por nombre y por mánager", () => {
  const d = datos([
    jugador("1", { nombre: "Á. Vallés", equipoId: "T2" }),
    jugador("2", { nombre: "Vallejo", equipoId: "T3" }),
    jugador("3", { nombre: "Valles mío", equipoId: "T1" }),
  ]);
  const ids = (f: Partial<Filtros>) => buscarRobos(d, p, { ...filtros, ...f }, AHORA).map((r) => r.jugador.id).sort();
  assert.deepEqual([ids({ nombre: "valles" }), ids({ nombre: " VALLE " }), ids({ nombre: "vallés a." }), ids({ nombre: "zz" })], [["1"], ["1", "2"], ["1"], []]);
  assert.deepEqual([ids({ equipoId: "T3" }), ids({ equipoId: "T3", nombre: "valles" }), ids({ equipoId: "T1" })], [["2"], [], []]);
});

test("el blindaje retrasa la apertura y la cuenta atrás va por orden", () => {
  const a = jugador("a", { bloqueadaHasta: enHoras(2), blindadoHasta: enHoras(20) });
  assert.equal(abreEn(a, AHORA), AHORA + 20 * 3_600_000);
  assert.equal(abreEn(jugador("z", { bloqueadaHasta: enHoras(-1) }), AHORA), 0);
  const d = datos([a, jugador("b", { bloqueadaHasta: enHoras(5) }), jugador("libre")]);
  assert.deepEqual(cuentaAtras(d, AHORA).map((x) => x.jugador.id), ["b", "a"]);
});

test("ventana cerrada solo en las 24 h previas a la jornada", () => {
  const semana = (h: number) => ({ numero: 1, enJuego: false, empieza: enHoras(h), cierra: null });
  assert.equal(ventanaCerradaHasta(semana(23), AHORA), AHORA + 23 * 3_600_000);
  assert.equal(ventanaCerradaHasta(semana(25), AHORA), null);
  assert.equal(ventanaCerradaHasta(semana(-1), AHORA), null);
});

test("mercado: estima la puja, quita lo cerrado y pone delante lo que más margen deja", () => {
  const oferta = (id: string, x: Partial<EnMercado> = {}): EnMercado => ({
    id, nombre: id, posicion: null, club: null, valor: 10e6, precio: 10e6, cierra: enHoras(5), deManager: false, ...x,
  });
  const r = evaluarMercado(
    [oferta("nuevo"), oferta("baja", { precio: 10.5e6 }), oferta("sube"), oferta("viejo", { cierra: enHoras(-1) })],
    p,
    AHORA
  );
  // Lo que se cobraría en 14 días: el valor esperado más un 5 %.
  assert.deepEqual(r.map((o) => [o.jugador.id, o.puja]), [["sube", 13e6 * 1.05], ["baja", 0], ["nuevo", null]]);
  // Aunque salga más barato, no se puede pujar por menos de su valor.
  assert.equal(evaluarMercado([oferta("baja", { precio: 9e6 })], p, AHORA)[0].puja, 0);
});

test("texto de la cuenta atrás", () => {
  assert.equal(textoRestante(26 * 3_600_000), "1 d 2 h");
  assert.equal(textoRestante(90 * 60_000), "1 h 30 min");
  assert.equal(textoRestante(30_000), "1 min");
});

test("riesgo de no vender: por tendencia, y nada con proyecciones antiguas", () => {
  const conRiesgo = { ...modelo, grupos: modelo.grupos.map((g) => ({ ...g, cae: 0.9, peor: 0.8 })) };
  const proy = {
    actualizadoEn: "",
    valorMinimo: 1_000_000,
    modelos: { 7: conRiesgo, 14: conRiesgo, 30: conRiesgo },
    jugadores: { x: { hasta: "", valores: [11e6, 10e6], max: [11e6, ""], min: [10e6, ""] } },
  } as never;
  const j = { id: "x", valor: 10e6 } as never;
  const [a, b] = riesgoDePerder(j, proy);
  assert.deepEqual([a.dias, a.prob, Math.round(a.perdida), b.dias], [7, 0.9, 2e6, 14]);
  assert.deepEqual(riesgoDePerder({ id: "x", valor: 500_000 } as never, proy), []);
  assert.deepEqual(riesgoDePerder(j, { ...(proy as object), modelos: { 7: modelo, 14: modelo, 30: modelo } } as never), []);
});

test("a quien sigue bloqueado y sube se le calcula lo que costará al abrirse", () => {
  const abre = (dias: number, x = {}) =>
    evaluarRobo(jugador("sube", { clausula: 10e6, bloqueadaHasta: new Date(AHORA + dias * 86_400_000).toISOString(), ...x }), p, AHORA)!;
  const { proyeccion } = abre(7);
  assert.ok(proyeccion![7] > 10e6);
  assert.equal(abre(7).pagaras, Math.round(proyeccion![7])); // la cláusula sube con el valor
  assert.equal(abre(7, { clausula: 90e6 }).pagaras, 90e6);
  assert.equal(abre(-1).pagaras, 10e6); // ya abierta: se paga lo de hoy
  assert.equal(margen(abre(7)), proyeccion![14] * 1.05 - abre(7).pagaras);
  assert.equal(margenMaximo(abre(7)), proyeccion![14] * 1.1 - abre(7).pagaras);
});

test("buen precio: gana un 3 % o más, un chollo desde el 10 %, y el valor tiene que llegar", () => {
  const robo = (cobro: number, x = {}, futuro = cobro / 1.05) => ({ clausula: 10e6, pagaras: 10e6, prob14: 0.8, proyeccion: { 7: futuro, 14: futuro, 30: futuro }, ...x }) as never;
  assert.equal(precioDe(robo(11e6)), "chollo");
  assert.equal(precioDe(robo(10.3e6)), "bueno");
  assert.equal(precioDe(robo(10.2e6)), null);
  assert.equal(precioDe(robo(11e6, { prob14: 0.4 })), null);
  assert.equal(precioDe(robo(11e6, { pagaras: 10.8e6 })), null); // al abrirse costará más que hoy
  assert.equal(precioDe(robo(550_000, { pagaras: 500_000 })), null); // un 10 %, pero son 50.000 €
  assert.equal(precioDe(robo(0, { proyeccion: null })), null);
});

test("recuperar cuenta las ofertas de LaLiga, y sin ellas solo el valor", () => {
  // Hoy vale 10; el valor no pasa de ahí, pero la mitad de las veces alguna oferta llega a 10,5.
  const ofertas = Array.from({ length: 101 }, (_, i) => 1 + i / 1000);
  const con = { ...modelo, grupos: modelo.grupos.map((g) => ({ ...g, maximos: Array(101).fill(1), ofertas })) };
  const prob = (clausula: number, m: object) =>
    evaluarRobo(jugador("sube", { clausula }), { ...p, modelos: { "7": m, "14": m, "30": m } } as Proyecciones)!.prob14!;
  assert.ok(Math.abs(prob(10.5e6, con) - 0.5) < 0.02);
  assert.equal(prob(11.5e6, con), 0);
  assert.equal(prob(10.5e6, { ...con, grupos: con.grupos.map((g) => ({ ...g, ofertas: undefined })) }), 0);
});

test("los baratos y los entrenadores tienen su propio modelo, y no entran en los consejos", () => {
  const de = (mediana: number) => {
    const m = { bordes: [], grupos: [{ casos: 9, mediana, maximos: [mediana] }] };
    return { "7": m, "14": m, "30": m };
  };
  const con: Proyecciones = {
    ...p, baratos: de(1.02), entrenadores: de(0.7),
    jugadores: { ...p.jugadores, mister: { ...tendencia([9e6, 10e6]), entrenador: true } },
  };
  const barato = jugador("sube", { valor: 5e5, clausula: 6e5 });
  assert.equal(evaluarRobo(barato, con)!.proyeccion![14], 5.1e5);
  assert.equal(evaluarRobo(jugador("mister"), con)!.proyeccion![14], 7e6);
  assert.equal(evaluarRobo(jugador("sube"), con)!.proyeccion![14], 13e6);
  assert.equal(evaluarRobo(barato, soloSeguros(con))!.proyeccion, null);
  assert.equal(evaluarRobo(jugador("mister"), soloSeguros(con))!.proyeccion, null);
});

test("puja según el plazo: hasta el partido solo cuentan las ofertas que caben", () => {
  const j: EnMercado = { id: "sube", nombre: "sube", posicion: null, club: null, valor: 10e6, precio: 10e6, cierra: enHoras(24), deManager: false };
  const puja = (plazo: "partido" | "7" | "14", partido: number | null = null) =>
    evaluarMercado([j], p, AHORA, plazo, () => partido && AHORA + partido * 86_400_000)[0];
  assert.equal(puja("7").puja, 11e6 * 1.05);
  assert.equal(puja("14").puja, 13e6 * 1.05);
  // Se compra en 1 día y juega en 8 y medio: siete ofertas, la última en el día 8.
  const lejos = puja("partido", 8.5);
  assert.equal(lejos.venta!.en, AHORA + 8 * 86_400_000);
  assert.ok(Math.abs(lejos.puja! - (11e6 + 2e6 / 7) * 1.05) < 1);
  // Una sola oferta puede ser buena o mala: de media, el valor. Con dos, un 2,5 % más.
  assert.ok(Math.abs(puja("partido", 2.5).puja! - (10e6 + (1e6 * 2) / 7)) < 1);
  assert.ok(Math.abs(puja("partido", 3.5).puja! - (10e6 + (1e6 * 3) / 7) * 1.025) < 1);
  // Sin tiempo para venderlo, y sin saber cuándo juega.
  assert.deepEqual([puja("partido", 1.5).puja, puja("partido", 1.5).venta, puja("partido").puja], [0, null, null]);
});
