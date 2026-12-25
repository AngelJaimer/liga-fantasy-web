import assert from "node:assert/strict";
import { test } from "node:test";
import { estimarProbables, type Evidencia, type Nivel, type Oculta } from "../worker/src/estimacion.ts";
import { analizar, blindajesDe, rapidezDe, detectarSubidas, estimarSaldos, plantillasIniciales, ponerClausulas, ponerPlantillas, ponerValores, soloPagadas, type Movimiento } from "../worker/src/saldos.ts";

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
  assert.deepEqual(de(r, "A"), [60, 64]);
  // Con la subida vista de verdad, no se cuenta dos veces.
  const vista = estimar([mov(31, 1, "ua", 30 * M, "p")], { jugadores, subidas: [{ equipoId: "A", jugadorId: "p", en: T0 + 5 * DIA, coste: 10 * M }] });
  assert.deepEqual(de(vista, "A"), [60, 64]);
});

/** Valores exactos desde el 1 de agosto, en miles. */
const serie = (valores: Record<string, (number | null)[]>) => ({ desde: "2026-08-01", exacto: true, valores });
const tramos = (...t: [dias: number, valor: number][]) => t.flatMap(([dias, valor]) => Array<number>(dias).fill(valor));

test("la cláusula que sube sola con el valor no la paga nadie", () => {
  // Fichado el día 1 por 30 M; vale 30 hasta el 12 y 40,000123 desde entonces.
  const [compra] = ponerValores([mov(31, 1.5, "ua", 30 * M, "p")], serie({ p: tramos([12, 30_000], [30, 40_000.123]) }));
  assert.deepEqual(compra.valor, [30 * M, 30 * M]);
  const con = (clausula: number, valor: number) =>
    estimar([compra], { jugadores: [{ id: "p", equipoId: "A", clausula, valor }] }).equipos[0].desglose.subidas;
  assert.deepEqual(con(40_000_123, 40_000_123), [0, 0]); // sigue al valor
  assert.deepEqual(con(30 * M, 25 * M), [0, 0]); // el valor bajó y la cláusula volvió a su base
  assert.deepEqual(con(50_000_123, 40_000_123), [5 * M, 5 * M]); // subida desde el valor de entonces
  assert.deepEqual(con(50_000_123, 20 * M), [5 * M, 5 * M]); // aunque ahora valga menos
  // Con una cifra cualquiera no se sabe qué día se subió: de 30 o de 40 a 50.
  assert.deepEqual(con(50_000_777, 20 * M), [5_000_327, 10_000_389]);
});

test("pagar justo lo que valía el jugador ese día fue pagar la cláusula, sin subidas", () => {
  const v = serie({ p: tramos([12, 30_000], [30, 40_000.123]) });
  const pagado = (dia: number, importe: number) => {
    const r = estimar(ponerValores([mov(31, 1.5, "ua", 30 * M, "p"), mov(1, dia, "ub", importe, "p", "ua")], v));
    return [...r.equipos[0].desglose.subidas, r.clausulas.pagadas];
  };
  assert.deepEqual(pagado(20.5, 40_000_123), [0, 0, 1]);
  assert.deepEqual(pagado(20.5, 35 * M), [0, 0, 0]); // por debajo de la cláusula: oferta aceptada
  assert.deepEqual(pagado(10.5, 40_000_123), [0, 0, 0]); // aún bloqueado
  assert.deepEqual(pagado(20.5, 44_000_123), [2 * M, 2 * M, 1]);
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
  assert.deepEqual(vendido(12_993_631, 15_993_631), [1_500_000, 1_500_000, 1]);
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

test("fijar la cláusula con la subida mínima cuesta 1 €, no lo que la separa de su base", () => {
  // Vale 40 M al desbloquearse, se fija con 1 € y luego baja a 25.
  const v = serie({ p: tramos([12, 30_000], [6, 40_000.123], [30, 25_000]) });
  const [compra] = ponerValores([mov(31, 1.5, "ua", 30 * M, "p")], v);
  const con = (clausula: number, x = {}) =>
    estimar([compra], { jugadores: [{ id: "p", equipoId: "A", clausula, valor: 25 * M }], ...x }).equipos[0].desglose.subidas;
  assert.deepEqual(con(40_000_125), [1, 1]);
  assert.deepEqual(con(30_000_002), [1, 1]);
  // Fuera de esos días no se sabe, salvo que se le vigile desde que se fichó.
  const subidas = [{ equipoId: "A", jugadorId: "p", en: T0 + 5 * DIA, coste: 1 }];
  assert.ok(con(48_765_432, { subidas })[1] > 4 * M);
  assert.deepEqual(con(48_765_432, { subidas, vigilada: T0 + DIA }), [1, 1]);
  assert.ok(con(48_765_432, { subidas, vigilada: T0 + 3 * DIA })[1] > 4 * M);
});

test("los hábitos cuentan solo a los que ya no están bloqueados", () => {
  const v = serie(Object.fromEntries(["a", "b", "c", "d"].map((id) => [id, tramos([40, 10_000])])));
  const movs = ponerValores([mov(31, 1.5, "ua", 11 * M, "a"), mov(31, 1.5, "ua", 11 * M, "b"), mov(31, 1.5, "ub", 10 * M, "c"), mov(31, 30.5, "ub", 10 * M, "d")], v);
  const j = (id: string, equipoId: string, clausula: number, valor = 10) => ({ id, equipoId, clausula: clausula * M, valor: valor * M });
  const r = estimar(movs, { jugadores: [j("a", "A", 21), j("b", "A", 15, 15), j("c", "B", 10), j("d", "B", 20)] });
  const [a, b] = r.equipos.map((e) => e.habitos!);
  assert.deepEqual([a.subidos, a.desbloqueados, b.subidos, b.desbloqueados], [1, 2, 0, 1]); // b vale 15: subió sola
  assert.ok(Math.abs(a.sobreprecio! - 0.1) < 1e-9 && Math.abs(b.sobreprecio!) < 1e-9);
});

test("los valores en torno al desbloqueo se completan según llegan, y los redondeados no valen", () => {
  const v = serie({ p: Array.from({ length: 17 }, (_, i) => i + 1) });
  const guardado = { ...mov(31, 1.5, "ua", M, "p"), valorLibre: 9, valorOferta: 9 };
  const [r] = ponerValores([guardado], v);
  assert.deepEqual([r.valor, r.apertura], [[2000, 2000], [13_000, 14_000, 15_000, 16_000, 17_000]]);
  assert.ok(!("valorLibre" in r) && !("valorOferta" in r)); // lo de versiones anteriores se limpia
  assert.equal(ponerValores([r], serie({ p: Array.from({ length: 30 }, (_, i) => i + 1) }))[0].apertura!.length, 8);
  assert.deepEqual(ponerValores([guardado], { ...v, exacto: false }), [guardado]);
  // A las 00:20 no se sabe si ya había cambiado.
  assert.deepEqual(ponerValores([{ ...guardado, en: Date.parse("2026-08-05T22:20:00Z") }], v)[0].valor, [5000, 6000]);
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
  const con = (clausula: number, valor: number) => detectarSubidas([j("a", "A", 10)], [{ ...j("a", "A", clausula), valor }], 5);
  assert.deepEqual(con(14, 14), []); // sube con el valor
  assert.equal(con(20, 14)[0].coste, 3); // solo lo que pasa del valor
});

test("de las subidas guardadas se quitan las de la hora en que cambia el valor", () => {
  const en = (h: string) => ({ equipoId: "A", jugadorId: "a", en: Date.parse(`2026-12-24T${h}:00Z`), coste: 1 });
  assert.deepEqual(soloPagadas([en("23:31"), en("01:01"), en("12:00")]), [en("01:01"), en("12:00")]);
});

test("quien sube una cláusula no estaba en negativo, contando lo que ya había subido", () => {
  // 100 - 30 - 60 = 10 M, y subir a p de 30 a 60 costó 15: le faltan al menos 5 M por explicar.
  const compras = [mov(31, 1, "ua", 30 * M, "p"), mov(31, 1.1, "ua", 60 * M, "q")];
  const subida = (en: number, coste: number, desde = en - 0.02) => ({ equipoId: "A", jugadorId: "q", en: T0 + en * DIA, coste: coste * M, desde: T0 + desde * DIA });
  const min = (subidas: ReturnType<typeof subida>[], mas: Movimiento[] = [], vigilada: number | undefined = T0 + 18 * DIA) => {
    const q = 60 * M + 2 * subidas.reduce((n, s) => n + s.coste, 0);
    return de(estimar([...compras, ...mas], { subidas, vigilada, jugadores: [{ id: "p", equipoId: "A", clausula: 60 * M, valor: 25 * M }, { id: "q", equipoId: "A", clausula: q, valor: 55 * M }] }), "A")[0];
  };
  assert.equal(min([]), -5);
  assert.equal(min([subida(20, 2)]), 0); // tras pagarla no debía nada, y no ha movido más dinero
  assert.equal(min([subida(20, 2), subida(25, 3)]), 0);
  assert.equal(min([subida(20, 2)], [mov(31, 25, "ua", 7 * M, "r")]), -7); // y luego se endeudó pujando
  // Si movió dinero entre las dos lecturas, no se sabe cuánto tenía al subirla.
  assert.equal(min([subida(20, 2)], [mov(31, 19.99, "ua", 7 * M, "r")]), -14);
  // Sin vigilar aún, las de los que ya tenía pudieron ser posteriores.
  assert.equal(min([subida(20, 2)], [], Infinity), -7);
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

test("con un blindaje activo solo caben ofertas", () => {
  const compra = mov(31, 1, "ua", 30_000_123, "p");
  const venta = mov(1, 20, "ub", 40_000_500, "p", "ua");
  const subidas = (...m: Movimiento[]) => estimar(m).equipos.find((e) => e.equipoId === "A")!.desglose.subidas.map((x) => Math.round(x / M));
  assert.deepEqual(subidas(compra, venta), [0, 5]);
  assert.deepEqual(subidas(compra, mov(4, 19.5, "ua", 0, "p"), venta), [0, 0]);
  assert.deepEqual(subidas(compra, mov(4, 18, "ua", 0, "p"), venta), [0, 5]); // ya caducado
});

const evidencia = (x: Partial<Evidencia> = {}): Evidencia => ({
  equipoId: "A", saldo: 100 * M, margen: 0, diarias: 0, activas: 0, dudas: [], ocultas: [], minimos: [], topes: [], ...x,
});
const probable = (
  rival: Partial<Evidencia>,
  propio: { evidencia: Partial<Evidencia>; saldo: number } | null = null,
  liga: { niveles?: Nivel[]; podian?: number; ofertas?: number } = {}
) => {
  const evidencias = [evidencia({ equipoId: "B", ...rival }), ...(propio ? [evidencia(propio.evidencia)] : [])];
  return estimarProbables({
    evidencias, niveles: liga.niveles ?? [],
    abiertas: { total: evidencias.reduce((n, e) => n + e.dudas.length, 0), podian: liga.podian ?? 0, ofertas: liga.ofertas ?? 0 },
    propio: propio && { equipoId: "A", saldo: propio.saldo },
  }).equipos.B;
};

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

test("lo que se sabe que tiene hoy descarta historias, no las amontona en el mínimo", () => {
  const ocultas: Oculta[] = Array.from({ length: 8 }, () => ({ equipoId: "B", valor: 20 * M, dias: 5 }));
  const niveles: Nivel[] = Array.from({ length: 30 }, (_, i) => ({ equipoId: "C", valor: 20 * M, dias: 5, coste: (i % 6) * M }));
  const x = { saldo: 12 * M, ocultas };
  const libre = probable(x, null, { niveles });
  const con = probable({ ...x, minimos: [{ saldo: 12 * M, minimo: 0, diarias: 0, dudas: 0, ocultas: 8 }] }, null, { niveles });
  assert.ok(libre.bajo < 0 && con.bajo >= 0);
  assert.ok(con.medio > M && con.alto > con.medio, JSON.stringify(con));
});

test("si nadie ofrece menos que la cláusula abierta, lo dudoso son subidas", () => {
  const dudas = Array.from({ length: 10 }, () => ({ coste: 5 * M, indicio: 1 }));
  const nunca = probable({ dudas }, null, { podian: 150 });
  const aMenudo = probable({ dudas }, null, { podian: 150, ofertas: 75 });
  assert.ok(nunca.alto <= 55 * M, `${nunca.alto}`);
  assert.ok(aMenudo.medio > nunca.medio + 15 * M);
});

test("lo gastado en quien se vendió se copia de otros parecidos, antes los del mismo mánager", () => {
  const oculta = (dias = 5): Oculta => ({ equipoId: "B", valor: 20 * M, dias });
  const nivel = (equipoId: string, coste: number, dias = 5): Nivel => ({ equipoId, valor: 20 * M, dias, coste });
  const con = (niveles: Nivel[], dias?: number) => probable({ ocultas: Array.from({ length: 10 }, () => oculta(dias)) }, null, { niveles }).medio;
  const veces = (n: Nivel) => Array.from({ length: 25 }, () => n);
  assert.ok(con([...veces(nivel("B", 0)), ...veces(nivel("C", 5 * M))]) > con([...veces(nivel("B", 5 * M)), ...veces(nivel("C", 0))]) + 5 * M);
  // A los que nadie subió se los llevaron el primer día: no se parecen a quien aguantó 20.
  assert.ok(con([...veces(nivel("C", 0, 0)), ...veces(nivel("C", 5 * M, 20))], 20) < con([...veces(nivel("C", 0, 20)), ...veces(nivel("C", 5 * M, 0))], 20) - 3 * M);
});

test("lo vendido a LaLiga tras el bloqueo pudo haberse subido antes", () => {
  const plano = Array.from({ length: 40 }, () => 30_000);
  const v = { desde: "2026-08-01", exacto: true, valores: { p: plano, q: plano } };
  const movs = ponerValores([mov(9, 0, "ua", 0), mov(9, 0, "ub", 0), mov(31, 1, "ua", 20 * M, "p"), mov(33, 25, "ua", 30 * M, "p"), mov(31, 1, "ua", 20 * M, "q"), mov(33, 5, "ua", 30 * M, "q")], v);
  assert.deepEqual(movs[2].valor, [30 * M, 30 * M]); // con valores exactos no hace falta mirar los días de al lado
  const { evidencias } = analizar({ movimientos: movs, completo: true, usuarios: { ua: "A", ub: "B" }, jugadores: [], subidas: [], propio: null, ahora: T0 + 39 * DIA });
  assert.deepEqual(evidencias[0].ocultas, [{ equipoId: "A", valor: 30 * M, dias: 10 }]);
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

test("la plantilla inicial empieza con una cláusula de 5/3 de su valor", () => {
  const v = { desde: "2026-07-25", exacto: true, valores: { a: tramos([40, 6469.227]), barato: tramos([40, 300]), z: tramos([40, 9000]) } };
  const movs = [mov(9, 0.5, "ua", 0), mov(31, 3, "ua", 9 * M, "z")];
  const iniciales = plantillasIniciales(movs, ["a", "barato", "z"].map((id) => ({ id, equipoId: "A" })), { ua: "A" }, v);
  assert.deepEqual(iniciales.map((i) => [i.jugador, i.clausula]), [["z", undefined], ["a", 10_782_045], ["barato", M]].slice(1));
  const r = estimar([mov(1, 20, "ub", 12_782_045, "a", "ua")], { iniciales });
  assert.deepEqual([...r.equipos[0].desglose.subidas, r.clausulas.pagadas], [M, M, 1]);
});

test("blindajes: duran el doble en premium y el cupo vuelve al cerrarse la jornada", () => {
  const movimientos = [mov(4, 5, "ua", 0, "p"), mov(6, 10, "ua", 5 * M), mov(4, 9.96, "ub", 0, "q"), mov(4, 11, "ua", 0, "p"), mov(4, 13, "ua", 0, "p")];
  const usuarios = { ua: "A", ub: "B" };
  assert.deepEqual(blindajesDe({ movimientos, completo: true, usuarios }), { horas: 24, usados: { A: 2, B: 1 } });
  assert.equal(blindajesDe({ movimientos, completo: true, usuarios, esPremium: true })!.horas, 48);
  assert.equal(blindajesDe({ movimientos: [], completo: false, usuarios }), null);
});

test("mientras dura el blindaje, un traspaso solo puede ser una oferta", () => {
  // Bloqueo hasta el día 15; blindado el 20 y vendido 30 horas después.
  const compras = [mov(31, 1, "ua", 20 * M, "p"), mov(4, 20, "ua", 0, "p"), mov(1, 21.25, "ub", 30 * M, "p", "ua")];
  const pagadas = (esPremium: boolean) => {
    const r = estimar(compras, { esPremium });
    return r.equipos.find((e) => e.equipoId === "A")!.desglose.subidas[1] / M;
  };
  assert.deepEqual([pagadas(false), pagadas(true)], [5, 0]);
});

test("rapidez: cuenta desde que se abre de verdad, con bloqueo, blindaje y cláusulas cerradas", () => {
  const MIN = 1 / 1440;
  const compra = (dia: number, j: string) => mov(31, dia, "ua", M, j);
  const robo = (dia: number, j: string) => mov(1, dia, "ub", M, j, "ua");
  const movimientos = [
    compra(1, "p"), robo(15 + 2 * MIN, "p"), // a los 2 minutos
    compra(1, "q"), mov(4, 15.5, "ua", 0, "q"), robo(16.5 + 30 * MIN, "q"), // blindado un día: media hora
    compra(6, "r"), robo(21 + 10 * MIN, "r"), // se abría el 20, con las cláusulas cerradas hasta el 21
    compra(1, "s"), robo(5, "s"), // aún bloqueado: una oferta aceptada no cuenta
    compra(1, "t"), robo(25, "t"),
  ];
  const usuarios = { ua: "A", ub: "B" };
  const inicio = mov(31, 21, "ua").en;
  const r = rapidezDe({ movimientos, completo: true, usuarios, jornadas: [{ inicio, puntuaron: [] }] })!;
  assert.deepEqual([r.B.robos, r.B.en5min, r.B.enHora, r.B.mediana], [4, 1, 3, 0.5]);
  assert.equal(rapidezDe({ movimientos, completo: false, usuarios }), null);
});
