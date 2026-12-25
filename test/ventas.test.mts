import assert from "node:assert/strict";
import { test } from "node:test";
import { proximaRenovacion, ultimaRenovacion, umbralOferta, ventasPara, type Vendible } from "../lib/ventas.ts";
import type { EnMercado, JugadorLiga } from "../worker/src/laliga.ts";

const DIA = 86_400_000;
const AHORA = Date.parse("2026-12-25T12:00:00Z");

test("ofertas: cuantas más queden por llegar, más se puede pedir", () => {
  const u = [0, 1, 2, 3].map((n) => umbralOferta(n));
  assert.deepEqual(u.map((x) => Number(x.toFixed(4))), [0, 1, 1.025, 1.0391]);
  // Si el valor cae un 3 % al día, esperar compensa mucho menos.
  assert.ok(umbralOferta(3, -0.03) < 1);
  // Comprobado simulando: aceptar con el umbral rinde más que coger la primera.
  let s = 7;
  const azar = () => 0.9 + 0.2 * ((s = (s * 48271) % 2147483647) / 2147483647);
  let total = 0;
  for (let i = 0; i < 20_000; i++) {
    for (let quedan = 3; ; quedan--) {
      const o = azar();
      if (o >= umbralOferta(quedan)) { total += o; break; }
    }
  }
  assert.ok(Math.abs(total / 20_000 - 1.049) < 0.002);
});

test("cada liga renueva su mercado a su hora", () => {
  const m = (horas: number, deManager = false) => ({ cierra: new Date(AHORA + (horas * DIA) / 24).toISOString(), deManager }) as EnMercado;
  const renueva = proximaRenovacion([m(1, true), m(-2), m(7), m(31)], AHORA)!;
  assert.equal(renueva, AHORA + (7 * DIA) / 24);
  assert.equal(proximaRenovacion([], AHORA), null);
  assert.equal(ultimaRenovacion(renueva, AHORA + 3 * DIA), renueva + 2 * DIA);
  assert.equal(ultimaRenovacion(renueva, renueva), null);
});

const POS = ["Portero", "Defensa", "Defensa", "Defensa", "Centrocampista", "Centrocampista", "Centrocampista", "Centrocampista", "Delantero", "Delantero", "Delantero"];
const v = (id: string, posicion: string, cobro: number, coste: number, puntos: number): Vendible =>
  ({ jugador: { id, posicion } as JugadorLiga, cobro, coste, puntos });
const once = POS.map((p, i) => v(`t${i}`, p, 10, 0, 9));

test("ventas: primero los que bajan, sin tocar el once si llega y sin vender de más", () => {
  const banquillo = [v("cae", "Defensa", 10, -3, 1), v("sube", "Defensa", 10, 4, 1), v("mini", "Delantero", 1, -0.5, 1)];
  const vende = (falta: number, p = [...once, ...banquillo]) => ventasPara(falta, p)?.ventas.map((x) => x.jugador.id) ?? null;
  assert.deepEqual(vende(0), []);
  assert.deepEqual(vende(8), ["cae"]);
  assert.deepEqual(vende(11), ["mini", "cae"]);
  assert.deepEqual(vende(12), ["cae", "sube"]); // «mini» sobra
  assert.equal(vende(25)!.length, 3); // no llega con el banquillo: entran los del once
  // Muchos muy baratos también sumarían: mejor uno que lo cubra.
  const calderilla = Array.from({ length: 25 }, (_, i) => v(`c${i}`, "Defensa", 0.4, -0.1, 1));
  assert.deepEqual(vende(9, [...once, ...calderilla, v("uno", "Defensa", 10, 0.5, 1)]), ["uno"]);
  assert.equal(vende(8, once), null); // con once justos no se puede vender a nadie
});
