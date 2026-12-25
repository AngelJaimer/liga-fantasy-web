import assert from "node:assert/strict";
import { test } from "node:test";
import { estimarProbables, type Evidencia } from "../worker/src/estimacion.ts";
import { analizar, detectarSubidas, diaDeLasIniciales, estimarSaldos, plantillasIniciales, ponerClausulas, ponerPlantillas, ponerValores, saldoConFrecuencia, type Movimiento } from "../worker/src/saldos.ts";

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
    ahora: T0 + 39 * DIA,
    recompensas: [{ en: 0, veces: 1, normal: 100_000, premium: 200_000 }], ...x,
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

test("los hábitos se miden con los jugadores que tenían motivo para una subida", () => {
  const plano = (inicio: number, libre: number) => Array.from({ length: 40 }, (_, i) => (i < 12 ? inicio : libre));
  const v = { desde: "2026-08-01", valores: { a: plano(10_000, 20_000), b: plano(10_000, 20_000), c: plano(10_000, 5_000), d: plano(10_000, 20_000), e: plano(10_000, 20_000) } };
  const movs = ponerValores([
    mov(31, 1, "ua", 11 * M, "a"), mov(31, 1, "ua", 11 * M, "b"), mov(31, 1, "ua", 11 * M, "c"),
    mov(31, 1, "ub", 10 * M, "d"), mov(31, 30, "ub", 20 * M, "e"),
  ], v);
  const j = (id: string, equipoId: string, clausula: number) => ({ id, equipoId, clausula: clausula * M });
  // c no corría peligro y e sigue bloqueado: ninguno cuenta.
  const r = estimar(movs, { jugadores: [j("a", "A", 21), j("b", "A", 22), j("c", "A", 11), j("d", "B", 10), j("e", "B", 20)] });
  const [a, b] = r.equipos.map((e) => e.habitos!);
  assert.deepEqual([a.subidos, a.conMotivo, b.subidos, b.conMotivo], [2, 2, 0, 1]);
  assert.ok(Math.abs(a.sobreprecio! - 0.1) < 1e-9 && Math.abs(b.sobreprecio!) < 1e-9);
  // Media de la liga, 2 de 3, con peso de 4 jugadores.
  assert.ok(Math.abs(a.frecuencia! - (2 + 8 / 3) / 6) < 1e-9 && Math.abs(b.frecuencia! - 8 / 3 / 5) < 1e-9);
  assert.equal(estimar([]).equipos[0].habitos!.frecuencia, null);
});

test("el saldo por frecuencia reparte solo lo dudoso y no sale del rango", () => {
  const e = { min: 50 * M, max: 100 * M, desglose: { subidas: [10 * M, 50 * M] as [number, number], diarias: 10 * M } };
  assert.deepEqual([0, 0.5, 1].map((f) => saldoConFrecuencia(e, f, 0.5) / M), [95, 75, 55]);
  assert.equal(saldoConFrecuencia({ ...e, min: 60 * M }, 1, 0.5), 60 * M);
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

test("no puntuar por saldo negativo pone un tope, sin contar dos veces lo subido antes", () => {
  const jornadas = [{ inicio: T0 + 19 * DIA, puntuaron: ["B"] }];
  const aviso = mov(8, 20, "ua", 0);
  // En la jornada estaba a cero como mucho; después ganó 5 M y 21 recompensas.
  const a = estimar([aviso, mov(6, 25, "ua", 5 * M)], { jornadas }).equipos.find((e) => e.equipoId === "A")!;
  assert.deepEqual([a.max / M, a.sinTope! / M, a.negativas], [7.1, 109, 1]);
  assert.ok(a.min <= a.max && a.min / M === 5);
  // La cláusula de quien ya tenía se subió antes, así que no vuelve a restarse del tope.
  const clausulaVista = 50 * M;
  const v = [mov(31, 1, "ua", 30 * M, "p"), aviso, { ...mov(33, 30, "ua", 28 * M, "p"), clausulaVista }];
  assert.equal(estimar(v, { jornadas }).equipos[0].max / M, 30.1);
  // Un aviso sin jornada conocida no se usa.
  assert.equal(estimar([aviso]).equipos[0].negativas, undefined);
});

test("la recompensa diaria sigue lo que daba LaLiga cada día, y vale el doble en premium", () => {
  const recompensas = [{ en: 0, veces: 1, normal: 100_000, premium: 200_000 }, { en: T0 + 30 * DIA, veces: 2, normal: 100_000, premium: 200_000 }];
  const max = (x: object, movs: Movimiento[] = []) => {
    const r = estimar(movs, { recompensas, ...x });
    return [de(r, "A")[1], r.premium];
  };
  assert.deepEqual(max({}), [105, null]); // 30 días a 1 y 10 a 2
  assert.deepEqual(max({ esPremium: true }), [110, 0]);
  // Pasó a premium el día 20: 20 × 0,1 + 10 × 0,2 + 10 × 0,4.
  assert.deepEqual(max({ esPremium: true }, [mov(19, 20, "ua", 0)]), [108, T0 + 20 * DIA]);
});

test("blindado solo caben ofertas, y por menos del valor solo la cláusula", () => {
  const compra = mov(31, 1, "ua", 30_000_123, "p");
  const venta = mov(1, 20, "ub", 40_000_500, "p", "ua");
  const subidas = (...m: Movimiento[]) => estimar(m).equipos.find((e) => e.equipoId === "A")!.desglose.subidas.map((x) => Math.round(x / M));
  assert.deepEqual(subidas(compra, venta), [0, 5]);
  assert.deepEqual(subidas(compra, mov(4, 19.5, "ua", 0, "p"), venta), [0, 0]);
  assert.deepEqual(subidas(compra, mov(4, 18, "ua", 0, "p"), venta), [0, 5]); // ya caducado
  const valores = { desde: "2026-08-01", valores: { p: Array.from({ length: 25 }, (_, i) => (i < 17 ? 30_000 : 45_000)) } };
  const [barata] = ponerValores([{ ...venta }], valores);
  assert.equal(barata.valorOferta, 30 * M); // hace 4 días aún valía 30: pudo ser oferta
  assert.deepEqual(subidas(compra, { ...venta, valorOferta: 45 * M }), [4, 5]);
  assert.equal(estimar([compra, { ...venta, valorOferta: 45 * M }]).clausulas.pagadas, 1);
});

const evidencia = (x: Partial<Evidencia> = {}): Evidencia => ({
  equipoId: "A", saldo: 100 * M, margen: 0, diarias: 0, activas: 0, dudas: [], ocultas: [], minimos: [], topes: [], ...x,
});
const probable = (rival: Partial<Evidencia>, propio: { evidencia: Partial<Evidencia>; saldo: number } | null = null, cobroVisto?: number) =>
  estimarProbables({
    evidencias: [evidencia({ equipoId: "B", ...rival }), ...(propio ? [evidencia(propio.evidencia)] : [])],
    niveles: [], propio: propio && { equipoId: "A", saldo: propio.saldo }, cobroVisto,
  }).equipos.B;

test("sin nada dudoso, la estimación es exacta; con dudas, el margen se abre", () => {
  const { bajo, medio, alto } = probable({});
  assert.deepEqual([bajo, medio, alto], [100 * M, 100 * M, 100 * M]);
  const dudas = Array.from({ length: 10 }, () => ({ coste: 5 * M, indicio: 1 }));
  const p = probable({ dudas });
  assert.ok(p.bajo < p.medio && p.medio < p.alto && p.bajo >= 50 * M && p.alto <= 100 * M);
  // Lo que se parece a una oferta apenas resta.
  assert.ok(probable({ dudas: dudas.map((d) => ({ ...d, indicio: 0.02 })) }).medio > p.medio + 15 * M);
  assert.deepEqual(probable({ dudas }), p); // los mismos datos dan siempre lo mismo
});

test("el saldo propio enseña cómo es la liga, sin copiarse a los demás", () => {
  const dudas = Array.from({ length: 20 }, () => ({ coste: 5 * M, indicio: 1 }));
  const gastador = probable({ dudas }, { evidencia: { dudas }, saldo: 0 });
  const ahorrador = probable({ dudas }, { evidencia: { dudas }, saldo: 70 * M });
  assert.ok(ahorrador.medio > gastador.medio + 10 * M);
  assert.ok(ahorrador.alto - ahorrador.bajo > 10 * M);
});

test("puntuar y quedarse sin puntuar limitan la estimación", () => {
  const dudas = [{ coste: 60 * M, indicio: 1 }];
  const momento = { diarias: 0, dudas: 1, ocultas: 0, saldo: 40 * M };
  // Con la subida se habría quedado en −20 M: casi seguro que no la hubo.
  assert.ok(probable({ saldo: 40 * M, dudas, minimos: [{ ...momento, minimo: 0 }] }).medio === 40 * M);
  // Estaba en negativo, así que sí la hubo.
  assert.ok(probable({ saldo: 40 * M, dudas, topes: [{ ...momento, despues: 0, diariasDespues: 0 }] }).alto <= 0);
});

test("lo vendido a LaLiga tras el bloqueo pudo haberse subido antes", () => {
  const plano = Array.from({ length: 40 }, () => 30_000);
  const v = { desde: "2026-08-01", exacto: true, valores: { p: plano, q: plano } };
  const movs = ponerValores([mov(9, 0, "ua", 0), mov(9, 0, "ub", 0), mov(31, 1, "ua", 20 * M, "p"), mov(33, 25, "ua", 30 * M, "p"), mov(31, 1, "ua", 20 * M, "q"), mov(33, 5, "ua", 30 * M, "q")], v);
  assert.deepEqual(movs[2].valor, [30 * M, 30 * M]); // con valores exactos no hace falta mirar los días de al lado
  const { evidencias } = analizar({ movimientos: movs, completo: true, usuarios: { ua: "A", ub: "B" }, jugadores: [], subidas: [], propio: null, ahora: T0 + 39 * DIA });
  assert.deepEqual(evidencias[0].ocultas, [{ motivo: false, inicial: 30 * M, valor: 30 * M }]);
});

test("una puja no puede dejar a deber más del 20 % de la plantilla", () => {
  const plano = Array.from({ length: 40 }, () => 50_000);
  const v = { desde: "2026-08-01", exacto: true, valores: { inicial: plano, p: plano } };
  const compra = mov(31, 10, "ua", 105 * M, "p");
  const [m] = ponerPlantillas([compra], [{ id: "inicial", equipoId: "A" }, { id: "p", equipoId: "A" }], { ua: "A", ub: "B" }, v);
  assert.equal(m.plantilla, 50 * M); // la de antes de fichar
  const { evidencias } = analizar({ movimientos: [mov(9, 0, "ua", 0), m], completo: true, usuarios: { ua: "A" }, jugadores: [], subidas: [], propio: null, ahora: T0 + 39 * DIA });
  assert.deepEqual(evidencias[0].minimos.map((x) => [x.saldo / M, Math.round(x.minimo / M * 10) / 10]), [[-5, -10.5]]); // 20 % de 50 M, con un 5 % de holgura
});

test("la cláusula de la plantilla inicial solo se da por sabida si cuadra en varios jugadores", () => {
  const ids = ["a", "b", "c", "d"];
  const v = { desde: "2026-07-25", exacto: true, valores: Object.fromEntries(ids.map((id, i) => [id, Array.from({ length: 40 }, (_, d) => 10_000 + i + d / 1000 + 0.123)])) };
  const movs = [mov(9, 0.5, "ua", 0)];
  const iniciales = plantillasIniciales(movs, ids.map((id) => ({ id, equipoId: "A" })), { ua: "A" }, v);
  assert.equal(iniciales.length, 4);
  const con = (n: number) => new Map(iniciales.slice(0, n).map((i) => [i.jugador, i.valores[1] + 2 * M]));
  assert.equal(diaDeLasIniciales(iniciales, con(3)), 1);
  assert.equal(diaDeLasIniciales(iniciales, con(2)), null);
});
