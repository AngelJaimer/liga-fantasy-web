import assert from "node:assert/strict";
import { test } from "node:test";
import { analizar, contextoDe, type Partidos } from "../lib/inteligencia.ts";
import { nivelDeRiesgo, planBlindaje, riesgoDeRobo } from "../lib/blindajes.ts";
import type { Proyecciones } from "../lib/robos.ts";
import type { DatosLiga, EnMercado, JugadorLiga } from "../worker/src/laliga.ts";

const AHORA = Date.parse("2026-12-24T12:00:00Z");
const enDias = (d: number) => new Date(AHORA + d * 86_400_000).toISOString();
const jugador = (id: string, equipoId: string, x: Partial<JugadorLiga> = {}): JugadorLiga => ({
  id, nombre: id, posicion: "Delantero", club: null, estado: "ok", equipoId, valor: 10e6,
  clausula: 10e6, bloqueadaHasta: null, blindadoHasta: null, puntos: 0, media: 0, ...x,
});
const venta = (id: string, x: Partial<EnMercado> = {}): EnMercado => ({
  id, nombre: id, posicion: "Delantero", club: null, valor: 10e6, precio: 9e6, cierra: enDias(1), deManager: false, ...x,
});
const modelo = {
  bordes: [0],
  grupos: [
    { casos: 50, mediana: 0.8, maximos: Array(101).fill(1) },
    { casos: 60, mediana: 1.2, maximos: Array.from({ length: 101 }, (_, i) => 1 + i / 100) },
  ],
};
const sube = { hasta: "", valores: [9e6, 10e6], max: [1, ""] as [number, string], min: [1, ""] as [number, string] };
const baja = { ...sube, valores: [11e6, 10e6] };
const IDS = ["sube", "sube2", "sube3", "caro", "lesion"];
const proy: Proyecciones = {
  actualizadoEn: "", valorMinimo: 1e6, modelos: { "7": modelo, "14": modelo, "30": modelo },
  jugadores: { ...Object.fromEntries(IDS.map((i) => [i, sube])), baja, crack: baja },
};
const ficha = (media: number, ultimos5 = media, estado = "ok") => ({ club: "1", estado, media, ultimos5, jugados5: 5 });
/** Siempre titular, con los mismos puntos en todas. */
const fijo = (puntos: number) => ({ nombre: "", puntos: Array(17).fill(puntos), minutos: Array(17).fill(90) });
const partidos: Partidos = {
  actualizadoEn: "", titulares: { Portero: 3, Defensa: 3, Centrocampista: 3, Delantero: 3 },
  historial: { sube: fijo(3), sube2: fijo(3), sube3: fijo(3), caro: fijo(3), baja: fijo(5), lesion: fijo(9), crack: fijo(9) },
  clubes: { "1": { nombre: "Uno", proximos: [
    { jornada: 17, fecha: enDias(-1), rival: "Pasado", casa: true, defensa: 1, ataque: 1 },
    { jornada: 18, fecha: enDias(5), rival: "Dos", casa: false, defensa: 0.8, ataque: 1.2 },
  ] } },
  jugadores: { sube: ficha(3), sube2: ficha(3), sube3: ficha(3), caro: ficha(3), baja: ficha(5, 2), lesion: ficha(9, 9, "injured"), crack: ficha(9) },
};
const datos = (jugadores: JugadorLiga[], mercado: EnMercado[] | null = []): DatosLiga => ({
  liga: "", actualizadoEn: "", semana: null, equipos: [], jugadores, mercado, miEquipo: null, saldos: null,
  blindajes: { horas: 48, usados: { Y: 2 } }, // sin ninguno para el equipo propio
});
const ver = (d: DatosLiga, disponible: number | null = 50e6) => analizar(d, "Y", disponible, proy, partidos, AHORA);
const ids = (l: { id: string }[]) => l.map((c) => c.id);

test("cláusulas: avisa de las que suben y se abren pronto, no de las que bajan o siguen lejos", () => {
  const r = ver(datos([
    jugador("sube", "Y", { bloqueadaHasta: enDias(0.9) }),
    jugador("sube2", "Y", { bloqueadaHasta: enDias(1.1) }),
    jugador("sube3", "Y", { clausula: 30e6 }),
    jugador("caro", "Y"), // ya abierta
    jugador("baja", "Y"),
  ]));
  assert.deepEqual(ids(r.clausulas), ["caro", "sube"]);
  // Percentil 75 = 17,5 M; subir 7,5 M cuesta la mitad.
  assert.match(r.clausulas[0].accion, /17,5 M€.*3,8 M€/);
});

test("blindar: primero quien más se perdería, y los demás suben la cláusula", () => {
  const con = (usados: Record<string, number>, jugadores = [
    jugador("sube", "Y", { clausula: 11.2e6 }),
    jugador("sube2", "Y", { clausula: 11e6, bloqueadaHasta: enDias(0.5) }),
    jugador("sube3", "Y", { clausula: 10e6, bloqueadaHasta: enDias(3) }),
    jugador("baja", "Y"),
  ]) => ver({ ...datos(jugadores), semana: { numero: 18, enJuego: false, empieza: enDias(8), cierra: enDias(11) }, blindajes: { horas: 48, usados } });
  const r = con({});
  // Uno se guarda para el que se abre en 3 días, que vale más la pena: aún no toca avisar de él.
  assert.deepEqual([ids(r.blindar), ids(r.clausulas), r.sinBlindaje, r.blindajesLibres], [["sube2"], ["sube"], ["sube"], 2]);
  assert.match(r.blindar[0].accion, /en cuanto se abra/);
  assert.match(r.clausulas[0].motivos.join(), /hacen más falta para sube3 y sube2/);
  assert.deepEqual(r.desbloqueos.map((d) => [d.id, d.plan]), [["sube2", "blindar"], ["sube3", "blindar"]]);
  assert.deepEqual([ids(con({ Y: 1 }).blindar), ids(con({ Y: 2 }).blindar)], [[], []]);
  assert.match(con({}, [jugador("sube", "Y")]).blindar[0].accion, /^Blíndalo ya$/);
});

test("riesgo de robo: un barato que juega corre peligro aunque no sea negocio", () => {
  const j = (valor: number, clausula: number) => jugador("x", "Y", { valor, clausula });
  const riesgo = (...p: Parameters<typeof riesgoDeRobo>) => nivelDeRiesgo(riesgoDeRobo(...p)!);
  assert.equal(riesgo(j(745_253, 1e6), 0.005, [7, -3, null, 6]), "alto");
  assert.equal(riesgo(j(30e6, 34e6), 0.02, [2, 9, 14, 8]), "alto");
  assert.equal(riesgo(j(864_678, 1e6), 0.005, [0, 0, 0, 4]), "bajo"); // barato, pero no juega
  assert.equal(riesgo(j(37e6, 61e6), 0, [7, -1, 6, 4]), "bajo");
  assert.ok(riesgoDeRobo(j(5e6, 6e6), 0.01, [6, 6])! > riesgoDeRobo(j(5e6, 6e6), 0.01, [0, null])!);
  assert.equal(riesgoDeRobo(j(5e6, 6e6), null, [6]), null); // recién llegado al juego
  assert.equal(riesgoDeRobo(j(5e6, 6e6), 0.01, []), null);
});

test("blindar: el plan busca acabar con las cláusulas cerradas", () => {
  const H = 3_600_000, inicio = AHORA + 100 * H; // cierran en 76 h
  const semana = { numero: 18, enJuego: false, empieza: new Date(inicio).toISOString(), cierra: null };
  const plan = (abreEnHoras: number | null, horas = 48) => {
    const p = planBlindaje(jugador("a", "Y", { bloqueadaHasta: abreEnHoras === null ? null : enDias(abreEnHoras / 24) }), semana, inicio, horas, AHORA);
    return { ...p, cuando: p.cuando && (p.cuando - AHORA) / H, protegidoHasta: (p.protegidoHasta - AHORA) / H, esperar: p.esperar && (p.esperar - AHORA) / H };
  };
  assert.deepEqual(plan(null), { cuando: 0, antes: false, protegidoHasta: 48, hastaJornada: false, esperar: 28 });
  assert.deepEqual(plan(30), { cuando: 30, antes: false, protegidoHasta: 100, hastaJornada: true, esperar: null });
  assert.equal(plan(30, 24).hastaJornada, false); // en una liga normal no llega
  // Se desbloquea con las cláusulas ya cerradas: nadie puede robarlo hasta la jornada.
  assert.deepEqual(plan(80), { cuando: 100, antes: true, protegidoHasta: 148, hastaJornada: false, esperar: null });
});

test("cláusulas: la que baja con el valor se fija subiéndola lo mínimo", () => {
  const conRiesgo: Proyecciones = { ...proy, modelos: { ...proy.modelos, "7": { ...modelo, grupos: [{ ...modelo.grupos[0], cae: 0.9, peor: 0.7 }, { ...modelo.grupos[1], cae: 0.2, peor: 0.9 }] } } };
  const con = (id: string, x = {}) =>
    analizar(datos([jugador(id, "Y", { bloqueadaHasta: enDias(9), ...x })]), "Y", 0, conRiesgo, partidos, AHORA).clausulas.map((c) => c.accion);
  assert.deepEqual(con("baja"), ["Sube la cláusula lo mínimo: te cuesta 1 €"]); // aunque siga bloqueado
  assert.deepEqual(con("baja", { clausula: 10e6 + 2 }), []); // ya está fijada
  assert.deepEqual(con("sube"), []);
  const con2 = (saldo: number) => analizar({ ...datos([jugador("baja", "Y")]), miEquipo: { id: "Y", saldo, disponible: -5e6 } as DatosLiga["miEquipo"] }, "Y", -5e6, conRiesgo, partidos, AHORA);
  assert.deepEqual([con2(-1).clausulas, con2(-1).clausulasEnEspera], [[], ["baja"]]); // en negativo no se puede
  assert.deepEqual([ids(con2(1e6).clausulas), con2(1e6).clausulasEnEspera], [["baja"], []]); // solo tiene pujas pendientes
});

test("en negativo no se recomienda subir cláusulas: se blinda, o se espera a volver a cero", () => {
  const con = (saldo: number, usados: number, estilo: "prudente" | "agresivo" = "prudente") => {
    const d = datos([jugador("sube", "Y", { clausula: 11.2e6 }), jugador("sube2", "Y", { clausula: 12.3e6 })]);
    d.blindajes = { horas: 48, usados: { Y: usados } };
    d.miEquipo = { id: "Y", saldo, disponible: saldo } as DatosLiga["miEquipo"];
    const r = analizar(d, "Y", saldo, proy, partidos, AHORA, 0, null, estilo);
    return [ids(r.blindar), ids(r.clausulas), r.clausulasEnEspera];
  };
  const [blindar, subir] = con(20e6, 0);
  assert.deepEqual([...blindar, ...subir].sort(), ["sube", "sube2"]);
  assert.deepEqual(con(-20e6, 0), [["sube", "sube2"], [], []]);
  assert.deepEqual(con(-20e6, 1), [["sube"], [], ["sube2"]]);
  assert.deepEqual(con(-20e6, 2), [[], [], ["sube", "sube2"]]);
  // Uno muy barato: subirla unos miles no cambia nada, ni en positivo ni en negativo.
  const barato = (saldo: number) => {
    const d = datos([jugador("sube", "Y", { valor: 0.1e6, clausula: 0.112e6 })]);
    d.miEquipo = { id: "Y", saldo, disponible: saldo } as DatosLiga["miEquipo"];
    const r = analizar(d, "Y", saldo, { ...proy, valorMinimo: 0 }, partidos, AHORA, 0, null, "prudente");
    return [r.blindar, r.clausulas, r.clausulasEnEspera];
  };
  assert.deepEqual([barato(20e6), barato(-20e6)], [[[], [], []], [[], [], []]]);
});

test("cláusulas: si a ningún rival le llega el dinero, no hace falta subirla", () => {
  const d = datos([jugador("sube", "Y")]);
  const con = (min: number, max: number, completo = true) => ({
    ...d, equipos: [{ id: "X", nombre: "Ana", puntos: 0, posicion: 1 }],
    saldos: { completo, movimientos: 1, desde: null, equipos: [{ equipoId: "X", min, max, partida: null, desglose: { premios: 0, otrosPremios: 0, ventas: 0, compras: 0, vendidoAManagers: 0, compradoAManagers: 0, subidas: [0, 0] as [number, number], diarias: 0 } }], clausulas: { pagadas: 0, acertadas: 0 }, control: null },
  });
  assert.deepEqual(ver(con(1e6, 9e6)).clausulas, []);
  assert.deepEqual(ids(ver(con(1e6, 9e6, false)).clausulas), ["sube"]); // historial a medias: no se descarta
  assert.ok(ver(con(1e6, 11e6)).clausulas[0].motivos.includes("Quizá les llegue: Ana"));
  assert.ok(ver(con(10e6, 11e6)).clausulas[0].motivos.includes("Les llega el dinero: Ana"));
});

test("vender: los que caen y no están ya en el mercado; sin mercado no se opina", () => {
  assert.deepEqual(ids(ver(datos([jugador("baja", "Y"), jugador("sube", "Y")])).vender), ["baja"]);
  assert.deepEqual(ver(datos([jugador("baja", "Y")], [venta("baja")])).vender, []);
  assert.deepEqual(ver(datos([jugador("baja", "Y")], null)).vender, []);
});

test("vender: rendir mal no basta si el valor sube", () => {
  const malo = { ...partidos, jugadores: { sube: { ...ficha(8, 2), jugados5: 1 } } };
  assert.deepEqual(analizar(datos([jugador("sube", "Y")]), "Y", null, proy, malo, AHORA).vender, []);
  const sinTendencia = { ...proy, jugadores: {} };
  assert.deepEqual(ids(analizar(datos([jugador("sube", "Y")]), "Y", null, sinTendencia, malo, AHORA).vender), ["sube"]);
});

test("pujar: solo lo que sube, cabe en el saldo, no es mío y puede jugar", () => {
  const d = datos(
    [jugador("sube", "Y")],
    [venta("sube"), venta("sube2"), venta("caro", { valor: 80e6, precio: 80e6 }), venta("lesion"), venta("baja")]
  );
  const { pujar } = ver(d);
  assert.deepEqual(ids(pujar), ["sube2"]);
  assert.deepEqual(pujar[0].datos[0], ["Puja mínima", 10e6]); // el valor, no el precio de salida
  assert.match(ver(d, 12e6).pujar[0].accion, /12 M€/);
  assert.deepEqual(ids(ver(d, null).pujar), ["caro", "sube2"]);
});

test("las pujas pendientes no son deuda, y su dinero vale para subir la misma puja", () => {
  const relleno = ["Portero", "Defensa", "Defensa", "Defensa", "Centrocampista", "Centrocampista", "Centrocampista", "Centrocampista", "Delantero", "Delantero", "Delantero"]
    .map((posicion, i) => jugador(`r${i}`, "Y", { posicion, valor: 1e6, clausula: null }));
  const con = (saldo: number, importe: number, jugadorId: string, deuda = 0) => {
    const d = datos([...relleno, jugador("baja", "Y")], [venta("sube2")]);
    d.miEquipo = { id: "Y", saldo, disponible: saldo - importe, pujas: [{ jugadorId, importe }] };
    return analizar(d, "Y", saldo - importe, proy, partidos, AHORA, deuda, null, "agresivo");
  };
  // Saldo positivo con más dinero en pujas que saldo: no hay que volver a cero.
  const otra = con(1e6, 9e6, "otro");
  assert.deepEqual([otra.planes, otra.limite], [[], null]);
  assert.deepEqual([otra.pujar, otra.sinDinero, otra.paraPujar], [[], [{ id: "sube2", nombre: "sube2", minimo: 10e6 }], 0]);
  assert.deepEqual([con(1e6, 9e6, "otro", 20e6).sinDinero, con(1e6, 9e6, "otro", 20e6).paraPujar], [[], 12e6]);
  // En negativo solo cuenta lo que se debe, sin las pujas.
  assert.ok(con(-5e6, 40e6, "otro").planes[0].venta.reunes >= 5e6);
  // La puja propia se puede subir, y no se propone como si fuera nueva.
  assert.match(con(12e6, 11e6, "sube2").pujar[0].accion, /^Ya has pujado 11 M€: puedes subir hasta 12 M€$/);
  assert.match(con(1e6, 11e6, "sube2").pujar[0].accion, /^Ya has pujado 11 M€: compensa, pero no te llega para subirla$/);
  assert.match(con(60e6, 50e6, "sube2").pujar[0].accion, /^Ya has pujado 50 M€: es más de lo que compensa, 12/);
});

test("la deuda permitida sirve para pujar, con aviso, pero no para cláusulas", () => {
  const d = datos([jugador("sube", "X")], [venta("sube", { deManager: true }), venta("sube2")]);
  const con = (disponible: number, deuda: number) => analizar(d, "Y", disponible, proy, partidos, AHORA, deuda, null, "agresivo");
  assert.deepEqual([con(-5e6, 0).pujar, con(-5e6, 14e6).pujar], [[], []]); // cuesta 10 M
  const r = con(-5e6, 16e6);
  assert.deepEqual([ids(r.pujar), ids(r.robar)], [["sube2"], []]);
  assert.match(r.pujar[0].accion, /11 M€/);
  assert.ok(r.pujar[0].motivos.some((m) => m.includes("negativo")));
  assert.ok(!con(50e6, 16e6).pujar[0].motivos.some((m) => m.includes("negativo")));
});

test("lo que vende un mánager no se puja: se roba si está abierto y gana en 7 días", () => {
  const suyo = (id: string, x: Partial<JugadorLiga> = {}) => jugador(id, "X", x);
  const d = datos(
    [
      jugador("caro", "Y"), suyo("sube"), suyo("baja"),
      suyo("sube2", { bloqueadaHasta: enDias(2) }), // bloqueada
      suyo("sube3", { clausula: 13e6 }), // proyección a 7 días: 12 M
    ],
    ["sube", "baja", "sube2", "sube3"].map((i) => venta(i, { deManager: true }))
  );
  const r = ver(d);
  assert.deepEqual(r.pujar, []);
  assert.deepEqual(ids(r.robar), ["sube"]);
  assert.ok(!ids(r.fichar).includes("sube"));
  assert.ok(r.fichar.every((c) => !c.accion.startsWith("Puja")));
  assert.deepEqual(ver(d, 5e6).robar, []);
  // Rentable, pero no está en venta.
  assert.deepEqual(ver(datos([suyo("sube")])).robar, []);
});

test("asegurados: puntos ya hechos en una jornada futura, si te llega el dinero", () => {
  const con = (puntos: number): Partidos => ({
    ...partidos,
    inicios: { 17: enDias(-3), 18: enDias(5), 23: enDias(40) },
    historial: Object.fromEntries(["sube", "baja", "lesion", "crack"].map((id) => [id, { nombre: id, puntos: [...Array(16).fill(2), 3, null, null, null, null, null, puntos] }])),
  });
  const d = datos([jugador("baja", "Y"), jugador("lesion", "X", { clausula: 12e6 }), jugador("crack", "X", { clausula: 90e6 })], [venta("sube")]);
  const r = analizar(d, "Y", 50e6, proy, con(14), AHORA);
  // El de LaLiga y el lesionado, que ya puntuó; crack no se puede pagar.
  assert.deepEqual(ids(r.asegurados), ["lesion", "sube"]);
  assert.deepEqual(ids(r.pujar), []); // no sale dos veces
  assert.match(r.asegurados[1].accion, /^Puja, sin pasar de/);
  assert.match(r.asegurados[1].motivos[0], /^Ya tiene 14 puntos en la jornada 23, hacia el 2 de febrero/);
  assert.equal(r.asegurados[0].adelantado?.puntos, 14);
  assert.ok(r.vender[0].motivos.some((m) => m.startsWith("En contra de vender: ya tiene 14 puntos")));
  const pocos = analizar(d, "Y", 50e6, proy, con(4), AHORA);
  assert.deepEqual([ids(pocos.asegurados), ids(pocos.pujar)], [[], ["sube"]]);
});

test("fichar: mejora a los míos y la cláusula se puede pagar pronto", () => {
  const mio = jugador("sube", "Y");
  assert.deepEqual(ids(ver(datos([mio, jugador("crack", "X")])).fichar), ["crack"]);
  assert.deepEqual(ver(datos([mio, jugador("crack", "X", { bloqueadaHasta: enDias(9) })])).fichar, []);
  assert.deepEqual(ver(datos([mio, jugador("crack", "X")]), 5e6).fichar, []);
  assert.deepEqual(ver(datos([mio, jugador("lesion", "X")])).fichar, []);
});

test("el próximo partido es el futuro, y el rival pesa según la posición", () => {
  const delantero = contextoDe("sube", "Delantero", null, partidos, AHORA);
  assert.equal(delantero.proximo?.rival, "Dos");
  assert.equal(delantero.dificultad, "favorable");
  const defensa = contextoDe("sube", "Defensa", null, partidos, AHORA);
  assert.equal(defensa.dificultad, "difícil");
  assert.ok(delantero.puntos! > 3 && defensa.puntos! < 3);
  assert.equal(contextoDe("nadie", "Defensa", "doubtful", partidos, AHORA).estado, "doubtful");
});

test("vender: acepta una oferta buena y espera ante una mala", () => {
  const con = (importe: number, de: string | null = null, saldo = 50e6, jornadaEn = 8, id = "baja") => {
    const d = datos([jugador(id, "Y")], [venta(id, { deManager: true }), venta("libre", { cierra: enDias(0.3) })]);
    d.miEquipo = { id: "Y", saldo, disponible: saldo, ofertas: [{ jugadorId: id, importe, de }] };
    d.semana = { numero: 18, enJuego: false, empieza: enDias(jornadaEn), cierra: enDias(jornadaEn + 3) };
    d.equipos = [{ id: "R", nombre: "Rival", manager: null, puntos: 0, posicion: 1, valor: 0 }] as unknown as DatosLiga["equipos"];
    return ver(d, saldo).vender[0];
  };
  assert.match(con(10.5e6).accion, /^Acepta la oferta de LaLiga: 10,5 M€/);
  assert.match(con(9.2e6).accion, /^Espera a otra oferta/);
  assert.match(con(9.2e6).motivos.join(), /la próxima, .*acepta desde/);
  assert.match(con(11e6, "R").accion, /^Acepta la oferta de Rival/);
  // En negativo y sin más ofertas antes de la jornada, cualquiera vale.
  assert.match(con(9.2e6, null, -5e6, 0.2).accion, /^Acepta/);
  assert.equal(con(10.5e6, null, 50e6, 8, "sube"), undefined); // en 14 días valdrá más
});

test("planes: lo que no llega se paga vendiendo a los que menos se echan de menos", () => {
  const relleno = ["Portero", "Defensa", "Defensa", "Defensa", "Centrocampista", "Centrocampista", "Centrocampista", "Centrocampista", "Delantero", "Delantero", "Delantero"]
    .map((posicion, i) => jugador(`r${i}`, "Y", { posicion, valor: 1e6, clausula: null }));
  const con = (saldo: number, abre: string | null = null) => {
    const d = datos([...relleno, jugador("baja", "Y"), jugador("sube", "X", { clausula: 11e6, bloqueadaHasta: abre }), jugador("caro", "X", { clausula: 30e6 })]);
    d.miEquipo = { id: "Y", saldo, disponible: saldo };
    d.semana = { numero: 18, enJuego: false, empieza: enDias(8), cierra: enDias(11) };
    return ver(d, saldo);
  };
  const plan = con(3e6).planes;
  assert.deepEqual(plan.map((p) => [p.robo?.id, p.venta.ventas.map((v) => v.jugador.id)]), [["sube", ["baja"]]]);
  assert.equal(con(20e6).planes.length, 0); // ya le llega
  assert.equal(con(3e6, enDias(0.5 / 24)).planes.length, 1); // se abre en media hora
  assert.equal(con(3e6, enDias(2 / 24)).planes.length, 0); // aún le pueden subir la cláusula
  const rojo = con(-5e6);
  assert.deepEqual(rojo.planes.map((p) => p.robo?.id ?? "cero"), ["cero"]); // no reúne 16 M€
  assert.equal(rojo.limite!.jornada, Date.parse(enDias(8)));
});

test("alineaciones: quien no va a ser titular no se recomienda", () => {
  const d = datos([jugador("crack", "X", { clausula: 9e6 })]);
  const con = (p: number | null) => analizar(d, "Y", 50e6, proy, partidos, AHORA, 0, p === null ? null : { actualizadoEn: "", jugadores: { crack: p } }).fichar;
  assert.deepEqual([ids(con(null)), ids(con(0.2))], [["crack"], []]);
  assert.match(con(0.9)[0].motivos.join(), /Titular probable: 90%/);
});

test("estilos: el prudente no se endeuda, el equilibrado hasta lo que cubren los suplentes", () => {
  const once = ["Portero", "Defensa", "Defensa", "Defensa", "Centrocampista", "Centrocampista", "Centrocampista", "Centrocampista", "Delantero", "Delantero", "Delantero"]
    .map((posicion, i) => jugador(`t${i}`, "Y", { posicion, clausula: null }));
  const con = (estilo: "prudente" | "equilibrado" | "agresivo", suplente: number, empieza = 8) => {
    const d = datos([...once, jugador("suplente", "Y", { valor: suplente, clausula: null })], [venta("sube2", { cierra: enDias(0.3) })]);
    d.semana = { numero: 18, enJuego: false, empieza: enDias(empieza), cierra: enDias(empieza + 3) };
    return ids(analizar(d, "Y", 0, proy, partidos, AHORA, 50e6, null, estilo).pujar);
  };
  assert.deepEqual([con("prudente", 20e6), con("equilibrado", 20e6), con("agresivo", 20e6)], [[], ["sube2"], ["sube2"]]);
  assert.deepEqual([con("equilibrado", 2e6), con("agresivo", 2e6)], [[], ["sube2"]]);
  // Lo comprado hoy ya no se podría vender antes de la jornada.
  assert.deepEqual(con("agresivo", 20e6, 1), []);
});

test("estilos: cada uno puja a su plazo, y lo que se paga con deuda, hasta la jornada", () => {
  const a = (mediana: number) => ({ ...modelo, grupos: modelo.grupos.map((g) => ({ ...g, mediana })) });
  const plazos = { ...proy, modelos: { "7": a(1.14), "14": a(1.4), "30": a(1.5) } };
  const d = { ...datos([], [venta("sube2", { cierra: enDias(0.5) })]), semana: { numero: 18, enJuego: false, empieza: enDias(3), cierra: enDias(6) } };
  const con = (estilo: "prudente" | "equilibrado" | "agresivo", disponible = 50e6) =>
    analizar(d, "Y", disponible, plazos, partidos, AHORA, 50e6, null, estilo).pujar[0];
  // Juega en 5 días: la última oferta llega en 4 y medio, cuando valdría un 9 % más, y hay cuatro para elegir.
  assert.match(con("prudente").accion, /sin pasar de 11,4 M€ \(vendiendo el 29 dic\)/);
  assert.match(con("equilibrado").accion, /sin pasar de 12 M€ \(vendiendo en 7 días\)/);
  assert.match(con("agresivo").accion, /sin pasar de 14,7 M€ \(vendiendo en 14 días\)/);
  // La jornada empieza en 3 días: con deuda caben dos ofertas, la última a los dos días y medio.
  const deuda = con("agresivo", 1e6);
  assert.match(deuda.accion, /sin pasar de 10,8 M€ \(vendiendo el 27 dic\)/);
  assert.match(deuda.motivos.join(), /Con deuda: véndelo/);
  // Con saldo para algo más, se queda en el saldo.
  assert.match(con("agresivo", 12e6).accion, /sin pasar de 12 M€/);
});

test("vender: si sube, no se acepta lo que se superaría esperando una semana", () => {
  // Como un caso real: sube un 5 % en 7 días y un 4,55 % en 14.
  const con = (mediana7: number, importe: number, titular?: number) => {
    const a = (mediana: number) => ({ ...modelo, grupos: modelo.grupos.map((g) => ({ ...g, mediana })) });
    const d = datos([jugador("sube", "Y")], [venta("sube", { deManager: true }), venta("libre", { cierra: enDias(0.3) })]);
    d.miEquipo = { id: "Y", saldo: 50e6, disponible: 50e6, ofertas: [{ jugadorId: "sube", importe, de: null }] };
    return analizar(d, "Y", 50e6, { ...proy, modelos: { 7: a(mediana7), 14: a(1.0455), 30: a(1.04) } }, partidos, AHORA, 0, titular === undefined ? null : { actualizadoEn: "", jugadores: { sube: titular } } as unknown as Parameters<typeof analizar>[7]).vender[0];
  };
  assert.equal(con(1.05, 10.78e6), undefined);
  const buena = con(1.05, 10.98e6);
  assert.match(buena.accion, /^Acepta la oferta de LaLiga: 10,98 M€|^Acepta la oferta de LaLiga: 11 M€/);
  assert.match(buena.motivos.join(), /Esperando hasta 7 días sacarías de media unos 10,9/);
  assert.match(con(1, 10.78e6).accion, /^Acepta/); // si no se mueve, un 7,8 % más es de las mejores
  // Si apunta a suplente y juega pronto, no se espera a después del partido.
  const suplente = con(1.05, 10.78e6, 0.1);
  assert.match(suplente.accion, /^Acepta/);
  assert.match(suplente.motivos.join(), /antes de su partido/);
  assert.equal(con(1.05, 10.78e6, 0.9), undefined);
});
