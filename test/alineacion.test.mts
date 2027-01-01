import assert from "node:assert/strict";
import { test } from "node:test";
import { desvioPorJugador, estimarJornada, funcionesDe, primerPartido, resultadoReal, resultadosEntrenador, sugerirOnce } from "../lib/alineacion.ts";
import type { FicheroAlineaciones, Partidos } from "../lib/inteligencia.ts";
import { prever, puntosSiTitular } from "../lib/puntos.ts";
import type { DatosLiga } from "../worker/src/laliga.ts";

const AHORA = Date.parse("2027-01-01T12:00:00Z");
const dia = (d: number) => new Date(AHORA + d * 86_400_000).toISOString();
const POS = ["Portero", "Defensa", "Centrocampista", "Delantero"];
const SIGLA = "PDCF";
const NADA = { capitan: false, banquillo: false, entrenador: false, formaciones: false };
const TODO = { capitan: true, banquillo: true, entrenador: true, formaciones: true };

/** «D5» es un defensa que siempre es titular y hace 5 puntos. */
function liga(ids: string[], { funciones = NADA, titular = {} as Record<string, number>, estado = {} as Record<string, string> } = {}) {
  const jugadores = ids.map((id) => ({
    id, nombre: id, posicion: POS[SIGLA.indexOf(id[0])], club: "Uno", estado: estado[id] ?? "ok", equipoId: "Y", valor: 1, clausula: 1,
    bloqueadaHasta: null, blindadoHasta: null, puntos: 0, media: 0,
  }));
  const puntos = (id: string) => Number(id.slice(1).split(".")[0]);
  const partidos: Partidos = {
    actualizadoEn: dia(0),
    inicios: { 17: dia(-9), 18: dia(1), 19: dia(8) },
    titulares: { Portero: 5, Defensa: 5, Centrocampista: 5, Delantero: 5 },
    clubes: {
      "1": { nombre: "Uno", proximos: [{ jornada: 18, fecha: dia(1), rival: "Dos", casa: true, defensa: 1, ataque: 1, gana: 0.6, empata: 0.2 }] },
      "2": { nombre: "Dos", proximos: [{ jornada: 18, fecha: dia(1), rival: "Uno", casa: false, defensa: 1, ataque: 1, gana: 0.2, empata: 0.2 }] },
    },
    jugadores: Object.fromEntries(ids.map((id) => [id, { club: "1", estado: "ok", media: 1, ultimos5: 1, jugados5: 5 }])),
    historial: Object.fromEntries(ids.map((id) => [id, { nombre: id, puntos: Array(17).fill(puntos(id)), minutos: Array(17).fill(90) }])),
  };
  const onces: FicheroAlineaciones = { actualizadoEn: "", clubes: { "1": { jornada: 18, jugadores: Object.fromEntries(ids.map((id) => [id, titular[id] ?? 1])) } } };
  const datos = {
    jugadores, funciones, equipos: [{ id: "Y", nombre: "Yo", puntos: 0, posicion: 1 }],
    entrenadores: [{ id: "malo", nombre: "Malo", club: "Dos", equipoId: "Y" }, { id: "bueno", nombre: "Bueno", club: "Uno", equipoId: "Y" }, { id: "ajeno", nombre: "Ajeno", club: "Uno", equipoId: "X" }],
  } as unknown as DatosLiga;
  return { datos, partidos, onces, ver: () => sugerirOnce(datos, "Y", partidos, onces, AHORA)! };
}
const BASE = ["P5", "D5", "D5.1", "D5.2", "C5", "C5.1", "C5.2", "F5", "F5.1", "F5.2"];
const ids = (js: { id: string }[]) => js.map((j) => j.id).sort();

test("puntos: cuenta los partidos de titular, se acerca a la media con pocos y el rival suma o resta", () => {
  const { partidos } = liga(["F9", "F1"]);
  const rival = partidos.clubes["1"].proximos[0];
  // (17 × 9 + 6 × 5) / 23
  assert.ok(Math.abs(puntosSiTitular("F9", "Delantero", partidos, rival)! - 7.96) < 0.01);
  assert.ok(Math.abs(puntosSiTitular("F9", "Delantero", partidos, { ...rival, ataque: 1.2 })! - 8.69) < 0.01);
  // Lo que hizo saliendo del banquillo no cuenta.
  partidos.historial!.F9.minutos = [...Array(16).fill(20), 90];
  assert.ok(Math.abs(puntosSiTitular("F9", "Delantero", partidos, rival)! - 39 / 7) < 0.01);
  assert.equal(puntosSiTitular("F9", "Delantero", { ...partidos, titulares: undefined }, rival), null);
});

test("puntos: la probabilidad publicada manda; sin ella se usan las últimas 5 jornadas", () => {
  const { partidos } = liga(["F5"]);
  const rival = partidos.clubes["1"].proximos[0];
  const con = prever("F5", "Delantero", 0.5, partidos, rival, AHORA)!;
  // La mitad de las veces 5 puntos; si no, sale algo menos de la mitad y hace unos 2.
  assert.ok(con.puntos > 2.5 && con.puntos < 3.2);
  assert.deepEqual([con.supuesto, con.titular], [false, 0.5]);
  const sin = prever("F5", "Delantero", null, partidos, rival, AHORA)!;
  assert.equal(sin.supuesto, true);
  assert.ok(sin.titular < 0.3); // solo una jornada conocida
});

test("once: los mejores dentro de las formaciones que deja la liga", () => {
  const js = ["P5", "D5", "D5.1", "D5.2", "D5.3", "C9", "C9.1", "C9.2", "C9.3", "C9.4", "C9.5", "F5", "F5.1", "F5.2"];
  const r = liga(js).ver();
  assert.deepEqual([r.jornada, r.opciones[0].huecos], [18, 0]);
  assert.equal(r.opciones[0].formacion[1], 5);
  assert.ok(!r.opciones.some((o) => o.formacion.join() === "3,6,1"));
  assert.equal(r.opciones[0].capitan, null);
  assert.equal(r.opciones[0].entrenador, null);
  assert.deepEqual(r.opciones[0].suplentes, []);
  const premium = liga(js, { funciones: { ...NADA, formaciones: true } }).ver();
  assert.equal(premium.opciones[0].formacion[1], 6);
  for (let i = 1; i < r.opciones.length; i++) assert.ok(r.opciones[i - 1].total >= r.opciones[i].total);
});

test("once: ni lesionados ni quien no va a jugar, aunque sean los mejores", () => {
  const r = liga([...BASE, "D5.3", "F9", "F9.1"], { titular: { F9: 0.05 }, estado: { "F9.1": "injured" } }).ver();
  const once = ids(r.opciones[0].lineas.flat());
  assert.ok(!once.includes("F9") && !once.includes("F9.1"));
  assert.equal(r.plantilla.find((j) => j.id === "F9.1")!.puntos, 0);
});

test("premium: capitán el que más suma, un suplente por línea y el entrenador con más opciones de ganar", () => {
  const r = liga([...BASE, "P3", "D4", "D4.1", "C4", "F7"], { funciones: TODO }).ver();
  const o = r.opciones[0];
  assert.equal(o.capitan!.id, "F7");
  assert.equal(o.entrenador!.id, "bueno");
  assert.ok(Math.abs(o.entrenador!.puntos - 3.4) < 1e-9);
  const posiciones = o.suplentes.map((j) => j.posicion);
  assert.equal(new Set(posiciones).size, posiciones.length);
  const once = o.lineas.flat();
  assert.ok(!o.suplentes.some((s) => once.includes(s)));
  const sinExtras = once.reduce((s, j) => s + j.puntos, 0);
  assert.ok(Math.abs(o.total - sinExtras - o.capitan!.puntos - 3.4) < 1e-6); // todos juegan: el banquillo no suma
  assert.ok(o.bajo < o.total && o.total < o.alto);
});

test("promedio: la media de las jornadas puntuadas, también del entrenador", () => {
  const l = liga([...BASE, "D5.3", "F8"], { funciones: TODO });
  l.partidos.historial!.F8.puntos = [null, 8, 0, 4];
  l.partidos.historial!.bueno = { nombre: "Bueno", puntos: [5, 2, null] };
  l.partidos.historial!.P5.puntos = [];
  const de = (id: string) => l.ver().plantilla.find((j) => j.id === id)!.promedio;
  assert.deepEqual([de("F8"), de("bueno"), de("malo"), de("P5")], [4, 3.5, null, null]);
});

test("premium: con un buen suplente compensa arriesgar con una duda", () => {
  // Una duda de 9 puntos (55 %) o un fijo de 6: sin banquillo, el fijo; con él, la duda, y el fijo la cubre.
  const js = ["P5", "D5", "D5.1", "D5.2", "D5.3", "D5.4", "C5", "C5.1", "C5.2", "C5.3", "F9", "F6"];
  const de = (banquillo: boolean) => {
    const { datos, partidos, onces } = liga(js, { funciones: { ...NADA, banquillo }, titular: { F9: 0.55 } });
    return sugerirOnce(datos, "Y", partidos, onces, AHORA)!.opciones.find((o) => o.formacion.join() === "5,4,1")!;
  };
  assert.deepEqual(ids(de(false).lineas[3]), ["F6"]);
  assert.deepEqual(ids(de(true).lineas[3]), ["F9"]);
  assert.ok(de(true).suplentes.some((s) => s.id === "F6"));
});

test("premium: por unas décimas no se sienta a quien suma más", () => {
  // Con la duda de titular se ganarían unas centésimas, porque el fijo la cubre desde el banquillo.
  const js = ["P5", "D5", "D5.1", "D5.2", "D5.3", "F5", "C5", "C5.1", "C5.2", "C6", "C7"];
  const { datos, partidos, onces } = liga(js, { funciones: { ...NADA, banquillo: true }, titular: { C7: 0.6, "C5.1": 0.6, "C5.2": 0.6 } });
  const o = sugerirOnce(datos, "Y", partidos, onces, AHORA)!.opciones.find((x) => x.formacion.join() === "4,5,1" || x.formacion.join() === "4,4,1") ?? null;
  assert.ok(o);
  for (const x of sugerirOnce(datos, "Y", partidos, onces, AHORA)!.opciones)
    for (const [i, linea] of x.lineas.entries()) {
      const s = x.suplentes.find((j) => j.posicion === POS[i]);
      assert.ok(!s || linea.every((j) => j.puntos >= s.puntos), `${x.formacion}: ${s?.id}`);
    }
});

test("entrenador: se enseña un resultado posible, el más probable", () => {
  const partido = { jornada: 18, fecha: "", rival: "", casa: true, defensa: 1, ataque: 1, gana: 0.83, empata: 0.13 };
  const [primero, segundo, tercero] = resultadosEntrenador(partido);
  assert.deepEqual([primero, segundo], [{ que: "Gana", puntos: 5, prob: 0.83 }, { que: "Empata", puntos: 2, prob: 0.13 }]);
  assert.deepEqual([tercero.que, tercero.puntos], ["Pierde", 0]);
  assert.equal(resultadosEntrenador({ ...partido, gana: 0.15, empata: 0.2 })[0].puntos, 0);
});

test("primer partido: a quién mirar una hora antes y con quién cambiarlo", () => {
  const l = liga([...BASE, "D5.3", "C4", "C3", "F9"], { estado: { F9: "injured" } });
  // Solo C5, C4 y F9 juegan el primero; los demás, tres horas después.
  const primero = l.partidos.clubes["1"];
  l.partidos.clubes["3"] = { nombre: "Tres", proximos: [{ ...primero.proximos[0], rival: "Cuatro" }] };
  for (const c of ["1", "2"]) l.partidos.clubes[c].proximos[0].fecha = dia(1.125);
  for (const id of ["C5", "C4", "F9"]) l.partidos.jugadores[id].club = "3";
  l.onces.clubes["3"] = l.onces.clubes["1"];
  const s = l.ver();
  const o = s.opciones.find((x) => x.formacion.join() === "4,3,3")!;
  const p = primerPartido(s, o, l.partidos)!;
  assert.deepEqual([p.partidos, p.oficiales], [[["Tres", "Cuatro"]], Date.parse(dia(1)) - 3_600_000]);
  assert.deepEqual(p.once.map((x) => [x.jugador.id, x.recambio?.id]), [["C5", "C4"]]);
  assert.deepEqual(ids(p.otros), ["C4"]); // el lesionado no
});

test("sin jugadores para un once legal, lo dice y enseña el que menos huecos deja", () => {
  const r = liga(BASE.slice(0, 9)).ver();
  assert.equal(r.opciones[0].huecos, 2);
});

test("sin los datos nuevos no se inventa nada, y se supone lo que lleva cada tipo de liga", () => {
  const { datos, partidos, onces } = liga(BASE);
  assert.equal(sugerirOnce(datos, "Y", { ...partidos, titulares: undefined }, onces, AHORA), null);
  assert.equal(sugerirOnce(datos, "Z", partidos, onces, AHORA), null);
  assert.equal(funcionesDe({ blindajes: { horas: 48, usados: {} } }).capitan, true);
  assert.equal(funcionesDe({ blindajes: { horas: 24, usados: {} } }).banquillo, false);
});

test("partido adelantado: sus puntos ya son seguros", () => {
  const l = liga([...BASE, "D5.3", "F1"]);
  l.partidos.historial!.F1.puntos.push(14);
  const r = l.ver();
  const j = r.plantilla.find((x) => x.id === "F1")!;
  assert.deepEqual([j.puntos, j.hecho, j.varianza], [14, true, 0]);
  assert.ok(r.opciones[0].lineas.flat().includes(j));
});

test("comparar: capitán doble, el suplente entra por quien no jugó y los puntos que faltan", () => {
  const l = liga([...BASE, "D4", "F7", "F4"], { funciones: TODO });
  const e = estimarJornada(l.datos, l.partidos, l.onces, AHORA)!;
  const equipo = e.equipos.Y;
  assert.equal(e.jornada, 18);
  const once = equipo.lineas.flat();
  assert.equal(once.length, 11);
  assert.equal(resultadoReal(e, "Y", l.partidos), null); // aún no ha empezado

  // Todos hacen 2, menos un delantero titular que no juega; el equipo del entrenador gana.
  const fuera = once.find((id) => id[0] === "F" && id !== equipo.capitan)!;
  const entra = equipo.suplentes[3]!;
  const despues = structuredClone(l.partidos);
  despues.actualizadoEn = dia(5);
  for (const [id, h] of Object.entries(despues.historial!)) {
    h.puntos[17] = id === fuera ? 0 : id === entra ? 6 : 2;
    h.minutos![17] = id === fuera ? 0 : 90;
  }
  despues.historial!.bueno = { nombre: "Bueno", puntos: [...Array(17).fill(null), 5] };
  const r = resultadoReal(e, "Y", despues)!;
  assert.deepEqual(r, { puntos: 10 * 2 + 2 + 6 + 5, faltan: 0, entraron: { [fuera]: entra } });
  assert.ok(desvioPorJugador(e, despues)!.jugadores >= 11);

  // A media jornada, quien no tiene puntos aún no ha jugado.
  despues.actualizadoEn = dia(1.5);
  despues.historial!.P5.puntos[17] = null;
  assert.equal(resultadoReal(e, "Y", despues)!.faltan, 1);
});
