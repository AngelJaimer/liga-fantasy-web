import assert from "node:assert/strict";
import { test } from "node:test";
import { detectarSubidas, estimarSaldos, medirTendencia, ponerClausulas, ponerValores, probarDesbloqueo, saldoProbable, type Movimiento } from "../worker/src/saldos.ts";

const T0 = Date.parse("2026-08-01T00:00:00Z");
const DIA = 86_400_000;
const M = 1e6;
let n = 0;
const mov = (tipo: number, dia: number, usuario1: string, importe: number, jugador: string | null = null, usuario2: string | null = null): Movimiento =>
  ({ id: String(n++), tipo, en: T0 + dia * DIA, usuario1, usuario2, jugador, importe });
const estimar = (movimientos: Movimiento[], x: Partial<Parameters<typeof estimarSaldos>[0]> = {}) =>
  estimarSaldos({
    // El día 0 fija el arranque de la liga; a los 39 días, 40 recompensas = 4 M.
    movimientos: [mov(9, 0, "ua", 0), mov(9, 0, "ub", 0), ...movimientos],
    completo: true, usuarios: { ua: "A", ub: "B" }, jugadores: [], subidas: [], propio: null,
    ahora: T0 + 39 * DIA, ...x,
  });
const de = (r: ReturnType<typeof estimar>, id: string) => {
  const e = r.equipos.find((x) => x.equipoId === id)!;
  return [e.min / M, e.max / M];
};

test("suma compras, ventas, premios y traspasos a los dos lados", () => {
  const r = estimar([mov(31, 1, "ua", 30 * M, "p"), mov(6, 5, "ua", 4 * M), mov(1, 20, "ub", 35 * M, "p", "ua"), mov(33, 25, "ub", 20 * M, "p")]);
  // B pagó 35 M por alguien que costó 30: A pudo gastarse hasta 2,5 M en subirla.
  assert.deepEqual(de(r, "A"), [106.5, 113]); // o nada, si fue una oferta aceptada
  assert.deepEqual(de(r, "B"), [85, 89]);
  assert.deepEqual(r.clausulas, { pagadas: 0, acertadas: 0 });
});

test("la subida de cláusula de quien sigue en plantilla baja el saldo", () => {
  const jugadores = [{ id: "p", equipoId: "A", clausula: 50 * M }, { id: "inicial", equipoId: "A", clausula: 90 * M }];
  const r = estimar([mov(31, 1, "ua", 30 * M, "p")], { jugadores });
  assert.deepEqual(de(r, "A"), [60, 74 - 9.25]);
  // Con la subida vista de verdad, no se cuenta dos veces.
  const vista = estimar([mov(31, 1, "ua", 30 * M, "p")], { jugadores, subidas: [{ equipoId: "A", jugadorId: "p", en: T0 + 5 * DIA, coste: 10 * M }] });
  assert.deepEqual(de(vista, "A"), [60, 64]);
});

test("con el valor del día del fichaje, la subida se sabe casi exacta", () => {
  const v = { desde: "2026-08-01", valores: { p: [null, 40000, 41000, 42000] } };
  // Robado por 30 M valiendo 41: empezó con 41 M, no con 30.
  const [m] = ponerValores([mov(1, 2, "ua", 30 * M, "p", "ub")], v);
  assert.deepEqual(m.valor, [40 * M, 42 * M]);
  const con = (clausula: number) => estimar([m], { jugadores: [{ id: "p", equipoId: "A", clausula }] }).equipos[0].desglose.subidas;
  assert.deepEqual(con(41 * M), [0, 0.5 * M]); // sin subir
  assert.deepEqual(con(50 * M), [4 * M, 5 * M]);
  assert.equal(ponerValores([mov(31, 20, "ua", M, "p")], v)[0].valor, undefined);
});

test("una cláusula que no cabía cuenta como fallo y corrige la estimación", () => {
  const pago = mov(1, 20, "ua", 110 * M, "p", "ub");
  const r = estimar([mov(31, 1, "ub", 100 * M, "p"), { ...pago, clausulaVista: 110 * M }]);
  assert.deepEqual(r.clausulas, { pagadas: 1, acertadas: 0 }); // tenía 102,1 M como mucho
  // Tras pagar se quedó a cero o más: hoy, entre 0 y lo cobrado desde entonces.
  assert.deepEqual(de(r, "A").map((x) => +x.toFixed(1)), [0, 1.9]);
});

test("con la última cláusula vista se sabe si fue cláusula u oferta, y cuánto se subió", () => {
  const compra = mov(31, 1, "ua", 30 * M, "p");
  const subidas = (salida: Movimiento) => {
    const movs = ponerClausulas([compra, salida], [{ id: "p", equipoId: "A", clausula: 40 * M }], T0 + 10 * DIA, { ua: "A", ub: "B" });
    assert.equal(movs[0].clausulaVista, undefined);
    const r = estimar(movs);
    return [r.equipos[0].desglose.subidas[1] / M, r.clausulas.pagadas];
  };
  assert.deepEqual(subidas(mov(1, 20, "ub", 40 * M, "p", "ua")), [5, 1]); // cláusula
  assert.deepEqual(subidas(mov(1, 20, "ub", 60 * M, "p", "ua")), [5, 0]); // oferta aceptada
  assert.deepEqual(subidas(mov(33, 20, "ua", 25 * M, "p")), [5, 0]); // vendido a LaLiga
});

test("si las últimas cifras son las del fichaje, se pagó la cláusula y la subida es segura", () => {
  const vendido = (precio: number, importe: number) => {
    const r = estimar([mov(31, 1, "ua", precio, "p"), mov(1, 20, "ub", importe, "p", "ua")]);
    return [...r.equipos[0].desglose.subidas, r.clausulas.pagadas];
  };
  const [min, max, pagadas] = vendido(12_993_631, 15_993_631);
  assert.deepEqual([max, pagadas], [1_500_000, 1]);
  assert.ok(min > 1_100_000); // sin el valor de aquel día queda un pequeño margen
  assert.deepEqual(vendido(12_993_631, 16_000_000), [0, 1_503_185, 0]); // pudo ser una oferta
  assert.deepEqual(vendido(13_000_000, 16_000_000), [0, 1_500_000, 0]); // cifras redondas: no se sabe
});

test("desde un saldo conocido solo cuenta lo de después", () => {
  const partidas = { A: { saldo: 50 * M, en: T0 + 20 * DIA } };
  const movs = [mov(31, 1, "ua", 30 * M, "viejo"), mov(6, 5, "ua", 9 * M), mov(6, 25, "ua", 4 * M),
    { ...mov(31, 30, "ua", 10 * M, "nuevo"), valor: [10 * M, 10 * M] as [number, number] }];
  const jugadores = [{ id: "viejo", equipoId: "A", clausula: 90 * M }, { id: "nuevo", equipoId: "A", clausula: 14 * M }];
  const sube = (dia: number) => ({ equipoId: "A", jugadorId: "viejo", en: T0 + dia * DIA, coste: 3 * M });
  const r = estimar(movs, { partidas, jugadores, subidas: [sube(10), sube(22)] });
  // 50 + 4 de premio - 10 del fichaje - 3 de la subida vista - 2 del nuevo; 20 días de recompensa.
  assert.deepEqual(de(r, "A"), [39, 41]);
  assert.deepEqual(r.equipos[0].partida, partidas.A);
  assert.equal(r.equipos[1].partida, null);
});

test("quien puntuó no estaba en negativo al empezar la jornada", () => {
  // A vende por 60 M (comprado por 10) y se queda en 0 o en −25 M según si fue una subida.
  const movs = [mov(31, 1, "ua", 10_000_001, "p"), mov(1, 20, "ub", 60_000_100, "p", "ua"), mov(31, 21, "ua", 150 * M, "q")];
  const jornada = { inicio: T0 + 25 * DIA, puntuaron: ["A"] };
  assert.ok(de(estimar(movs), "A")[0] < -24);
  assert.equal(de(estimar(movs, { jornadas: [jornada] }), "A")[0], 0);
  assert.ok(de(estimar(movs, { jornadas: [{ ...jornada, puntuaron: ["B"] }] }), "A")[0] < -24);
  assert.ok(de(estimar(movs, { jornadas: [{ ...jornada, inicio: T0 + 60 * DIA }] }), "A")[0] < -24); // aún no ha empezado
});

test("en las 24 horas antes de una jornada solo caben ofertas", () => {
  const movs = [mov(31, 1, "ua", 10_000_001, "p"), mov(1, 20, "ub", 60_000_100, "p", "ua")];
  const posible = (dia: number) =>
    estimar(movs, { jornadas: [{ inicio: T0 + dia * DIA, puntuaron: [] }] }).equipos[0].desglose.subidas[1];
  assert.equal(posible(20.5), 0);
  assert.ok(posible(22) > 24 * M);
  assert.ok(posible(19.9) > 24 * M);
});

test("una cifra redonda parece una oferta: sube el saldo probable, no el mínimo", () => {
  const con = (importe: number) => estimar([mov(31, 1, "ua", 10_000_001, "p"), mov(1, 20, "ub", importe, "p", "ua")]).equipos[0];
  const [oferta, dudosa] = [con(30 * M), con(30_000_100)];
  assert.ok(oferta.suelo > oferta.min + 9 * M);
  assert.equal(dudosa.suelo, dudosa.min);
  assert.ok(saldoProbable(oferta, 1) > saldoProbable(dudosa, 1) + 9 * M);
  assert.equal(saldoProbable(oferta, 50), oferta.min);
});

test("los premios por puntos y los del once ideal se cuentan aparte", () => {
  const r = estimar([mov(6, 5, "ua", 4 * M), mov(12, 5, "ua", M), mov(20, 6, "ua", M), mov(40, 7, "ua", M)]);
  const { premios, otrosPremios } = r.equipos[0].desglose;
  assert.deepEqual([premios, otrosPremios, de(r, "A")[0]], [4 * M, 2 * M, 106]);
  assert.deepEqual(r.sinContar, [40]); // un tipo nuevo no se cuela en silencio
});

test("un traspaso antes de 14 días o por debajo de la cláusula no es una cláusula", () => {
  const r = estimar([mov(31, 1, "ub", 30 * M, "p"), mov(1, 5, "ua", 40 * M, "p", "ub"), mov(1, 30, "ub", 20 * M, "p", "ua")]);
  assert.deepEqual(r.clausulas, { pagadas: 0, acertadas: 0 });
});

test("el equipo propio sirve de control y no sale entre los rivales", () => {
  const r = estimar([], { propio: { equipoId: "A", saldo: 101 * M } });
  assert.deepEqual([r.control!.real, r.control!.min, r.control!.max], [101 * M, 100 * M, 104 * M]);
  assert.deepEqual(r.equipos.map((e) => e.equipoId), ["B"]);
});

test("la tendencia dice dónde cae el saldo real propio dentro del rango", () => {
  const con = (saldo: number) => medirTendencia(estimar([], { propio: { equipoId: "A", saldo } })); // de 100 a 104 M
  assert.equal(con(101 * M), 0.75);
  assert.equal(con(200 * M), null);
  assert.equal(medirTendencia(estimar([])), null);
});

test("una venta dudosa solo es subida si valía más que su cláusula al desbloquearse", () => {
  const serie = (libre: number) => ({ desde: "2026-08-01", valores: { p: Array.from({ length: 30 }, (_, i) => (i < 14 ? 30_000 : libre)) } });
  const con = (libre: number, saldo: number) => {
    // Fichado por 30 M el día 1, libre el 15, vendido por algo más de 50 el 20.
    const movs = ponerValores([mov(31, 1, "ua", 30 * M, "p"), mov(1, 20, "ub", 50_000_100, "p", "ua")], serie(libre));
    return estimar(movs, { propio: { equipoId: "A", saldo } });
  };
  const sube = con(45_000, 112 * M);
  const oferta = con(25_000, 122 * M);
  assert.deepEqual([sube.dudosas, oferta.dudosas], [{ subida: 1, oferta: 0, sinDato: 0 }, { subida: 0, oferta: 1, sinDato: 0 }]);
  // 100 − 30 + 50, más la mitad de las diarias; menos 10 de subida solo si había motivo.
  assert.deepEqual([sube, oferta].map((r) => Math.round(r.control!.desbloqueo! / M)), [112, 122]);
  assert.deepEqual([sube.control!.min, sube.control!.max], [oferta.control!.min, oferta.control!.max]); // el rango no cambia
  assert.equal(probarDesbloqueo(oferta)!.sirve, true);
  assert.equal(probarDesbloqueo(sube)!.sirve, false); // acierta, pero no más que contarlas todas
  assert.equal(probarDesbloqueo(con(25_000, 90 * M))!.sirve, false);
  assert.equal(probarDesbloqueo(estimar([])), null);
});

test("el valor al desbloquearse se añade aunque ya se supiera el del fichaje", () => {
  const v = { desde: "2026-08-01", valores: { p: [1, 2, 3, ...Array(12).fill(5), 7, 6] } };
  const m = { ...mov(31, 1, "ua", M, "p"), valor: [9, 9] as [number, number] };
  const [r] = ponerValores([m], v);
  assert.deepEqual([r.valor, r.valorLibre], [[9, 9], 7000]);
  assert.equal(ponerValores([mov(31, 8, "ua", M, "p")], v)[0].valorLibre, undefined); // aún no ha llegado
});

test("sin el historial completo no se estima", () => {
  assert.deepEqual(estimar([], { completo: false }).equipos, []);
});

test("detectar subidas: mismo dueño y cláusula mayor", () => {
  const j = (id: string, equipoId: string, clausula: number) => ({ id, equipoId, clausula });
  assert.deepEqual(
    detectarSubidas([j("a", "A", 10), j("b", "A", 10), j("c", "A", 10)], [j("a", "A", 14), j("b", "B", 20), j("c", "A", 10)], 5),
    [{ equipoId: "A", jugadorId: "a", en: 5, coste: 2 }]
  );
});
