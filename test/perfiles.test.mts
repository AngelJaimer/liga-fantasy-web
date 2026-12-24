import assert from "node:assert/strict";
import { test } from "node:test";
import { crearPerfiles, medirEstrategia, nivelDe, reconstruirFichajes } from "../lib/perfiles.ts";

const DESDE = "2026-08-01";
const T0 = Date.parse(`${DESDE}T10:00:00Z`);
const DIA = 86_400_000;
const op = (dia: number, jugador: string, de: string | null, a: string | null, importe: number) =>
  ({ en: T0 + dia * DIA, jugador, de, a, importe });

test("cada fichaje se empareja con su salida, y la plantilla inicial no cuenta", () => {
  const f = reconstruirFichajes([op(9, "p", "A", "B", 30), op(1, "ini", "A", null, 5), op(2, "p", null, "A", 20), op(12, "p", "B", null, 10)]);
  assert.deepEqual(f.map((x) => [x.equipo, x.de, x.precio, x.salida?.importe, x.salida?.a]), [["A", null, 20, 30, "B"], ["B", "A", 30, 10, null]]);
});

// 100 jugadores: los pares suben un 1 % cada 5 días y los impares bajan otro tanto, con algo de ruido.
// Se cruzan a mitad de camino, para que los que suben no pesen siempre más por ser más caros.
const valores = {
  desde: DESDE,
  valores: Object.fromEntries(
    Array.from({ length: 100 }, (_, i) => [
      String(i),
      Array.from({ length: 120 }, (_, d) => Math.round(10_000 * (i % 2 ? 0.99 : 1.01) ** (d / 5 - 11) * (1 + ((i * 7 + d) % 5) / 500))),
    ])
  ),
};
const compras = (elegir: (k: number) => number) =>
  Array.from({ length: 60 }, (_, k) => ({ jugador: String(elegir(k)), en: T0 + (Math.floor(k / 4) * 7 + (k % 4)) * DIA }));

test("elegir siempre los que suben es estrategia; mezclar, no", () => {
  const bueno = medirEstrategia(compras((k) => (k * 2) % 100), valores);
  const malo = medirEstrategia(compras((k) => (k * 2 + 1) % 100), valores);
  // Al azar, pero siempre igual: una muestra suelta podría salir extrema.
  let semilla = 1;
  const mezclas = Array.from({ length: 200 }, () =>
    medirEstrategia(compras(() => (semilla = (semilla * 48271) % 2147483647) % 100), valores).estrategia!
  );
  assert.ok(bueno.estrategia! >= 95 && bueno.ventaja! > 0);
  assert.ok(malo.estrategia! <= 5 && malo.ventaja! < 0);
  const entre = (a: number, b: number) => mezclas.filter((x) => x >= a && x <= b).length / mezclas.length;
  assert.ok(entre(90, 100) < 0.2 && entre(0, 10) < 0.2 && entre(26, 74) > 0.35);
  assert.deepEqual(medirEstrategia(compras((k) => k).slice(0, 10), valores), { estrategia: null, ventaja: null });
});

test("el perfil suma puntos solo mientras fue suyo y descuenta la cláusula subida", () => {
  const perfiles = crearPerfiles({
    operaciones: {
      completo: true,
      movimientos: [op(1, "0", null, "A", 10e6), op(10, "0", "A", null, 12e6), op(11, "2", "YO", "A", 10e6), op(12, "4", null, "B", 10e6)],
      jornadas: { 1: { A: 50, B: 20, YO: 90 }, 2: { A: 60, B: 30, YO: 90 } },
    },
    equipos: [{ id: "A", puntos: 110 }, { id: "B", puntos: 50 }, { id: "YO", puntos: 180 }],
    jugadores: [{ id: "2", equipoId: "A", nombre: "Dos", clausula: 20e6, valor: 15e6 }, { id: "4", equipoId: "B", nombre: "Cuatro", clausula: 10e6, valor: 9e6 }],
    saldos: [], miEquipo: "YO",
    valores: { desde: DESDE, valores: {} },
    historial: { 0: { nombre: "Cero", puntos: [3, 8, 5] }, 2: { nombre: "Dos", puntos: [1, 1, 7] } },
    inicios: { 1: new Date(T0).toISOString(), 2: new Date(T0 + 5 * DIA).toISOString(), 3: new Date(T0 + 15 * DIA).toISOString() },
    ahora: T0 + 20 * DIA,
  });
  assert.deepEqual(perfiles.map((p) => [p.equipoId, p.peligro, p.nivel]), [["A", 100, "Peligroso"], ["B", 0, "No peligroso"]]);
  const a = perfiles[0];
  assert.deepEqual(a.ultimos.map((f) => [f.nombre, f.puntos, f.resultado]), [["Dos", 7, 0], ["Cero", 8, 2e6]]); // 15 − 10 − (20 − 10)/2
  assert.deepEqual([a.aMi, a.aManagersMes, a.total.enPositivo, a.forma], [1, 1, 1, 55]);
  assert.equal(a.notas.find((n) => n.titulo === "Dinero estimado")!.nota, null);
  assert.deepEqual([64, 65, 39].map(nivelDe), ["A vigilar", "Peligroso", "No peligroso"]);
});
