#!/usr/bin/env node
/**
 * Genera public/proyecciones.json: el valor reciente de cada jugador y un
 * modelo empírico de cómo evoluciona el valor según su último cambio diario.
 *
 * No es una predicción oficial. Se agrupan todos los casos de la temporada por
 * su cambio diario (en 8 grupos iguales) y se mira qué pasó después: hasta dónde
 * llegó el valor en 7, 14 y 30 días, y hasta dónde la mejor de las ofertas que LaLiga
 * hace cada día por quien está a la venta. La probabilidad de recuperar una cláusula es
 * la fracción de casos parecidos en los que alguna oferta alcanzó ese múltiplo.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { descargarHistoricos } from "./historico-laliga.mjs";
import { valoresDiarios } from "./valores-diarios.mjs";

const SALIDA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/proyecciones.json");
const HORIZONTES = [7, 14, 30];
const GRUPOS = 8;
// Por debajo de 1M manda el suelo de precio del juego y el valor se mueve mucho menos: van aparte.
const VALOR_MINIMO = 1_000_000;
/** Son pocos: con más grupos, cada uno tendría muy pocos casos. */
const GRUPOS_ENTRENADORES = 4;
const DIAS_VALIDACION = 15;
const DIAS_GRAFICO = 31;
/** LaLiga ofrece cada día al azar entre un 10 % menos y un 10 % más del valor. */
const MARGEN_OFERTA = 0.1;

const dia = (fecha) => Math.round(Date.parse(fecha) / 86_400_000);
const redondear = (n) => Math.round(n * 10_000) / 10_000;

function cuantil(ordenados, p) {
  return ordenados[Math.min(ordenados.length - 1, Math.floor(p * ordenados.length))];
}

/** Siempre los mismos números, para que el resultado solo cambie si cambian los datos. */
function azar(semilla) {
  let s = semilla;
  return () => (s = (s * 48_271) % 2_147_483_647) / 2_147_483_647;
}

function casos(historicos, horizonte, entra) {
  const salida = [];
  const al = azar(horizonte);
  for (const { valores } of historicos) {
    for (let i = 1; i + horizonte < valores.length; i++) {
      const v = valores[i].valor;
      if (!entra(v)) continue;
      if (dia(valores[i + horizonte].fecha) - dia(valores[i - 1].fecha) !== horizonte + 1) continue;
      let max = 0;
      let oferta = 0;
      for (let k = 1; k <= horizonte; k++) {
        const ese = valores[i + k].valor;
        max = Math.max(max, ese);
        oferta = Math.max(oferta, ese * (1 - MARGEN_OFERTA + 2 * MARGEN_OFERTA * al()));
      }
      salida.push({
        dia: dia(valores[i].fecha),
        cambio: v / valores[i - 1].valor - 1,
        max: max / v,
        oferta: oferta / v,
        final: valores[i + horizonte].valor / v,
      });
    }
  }
  return salida;
}

function grupoDe(bordes, cambio) {
  const i = bordes.findIndex((b) => cambio < b);
  return i === -1 ? bordes.length : i;
}

function entrenar(muestra, n = GRUPOS) {
  const cambios = muestra.map((c) => c.cambio).sort((a, b) => a - b);
  // Sin repetir: entre los baratos hay muchos cambios idénticos, y saldrían grupos vacíos.
  const bordes = [...new Set(Array.from({ length: n - 1 }, (_, i) => cuantil(cambios, (i + 1) / n)))];
  const grupos = Array.from({ length: bordes.length + 1 }, () => []);
  for (const c of muestra) grupos[grupoDe(bordes, c.cambio)].push(c);
  return {
    bordes,
    grupos: grupos.map((g) => {
      const max = g.map((c) => c.max).sort((a, b) => a - b);
      const final = g.map((c) => c.final).sort((a, b) => a - b);
      const oferta = g.map((c) => c.oferta).sort((a, b) => a - b);
      const percentiles = (xs) => (g.length ? Array.from({ length: 101 }, (_, p) => redondear(cuantil(xs, p / 100))) : []);
      return {
        casos: g.length,
        mediana: g.length ? redondear(cuantil(final, 0.5)) : 1,
        // Riesgo de no vender: parte que acaba valiendo menos y múltiplo del peor 10%.
        cae: g.length ? redondear(final.filter((f) => f < 1).length / g.length) : 0,
        peor: g.length ? redondear(cuantil(final, 0.1)) : 1,
        // Percentiles 0..100 del máximo alcanzado, como múltiplo del valor inicial.
        maximos: percentiles(max),
        // Lo mismo con la mejor oferta de LaLiga de esos días.
        ofertas: percentiles(oferta),
      };
    }),
  };
}

/** Entrena con lo antiguo y mide el error (Brier, menos es mejor) en lo reciente. */
function validar(muestra, horizonte) {
  const ultimo = muestra.reduce((m, c) => Math.max(m, c.dia), 0);
  const inicioPrueba = ultimo - DIAS_VALIDACION + 1;
  const pasado = muestra.filter((c) => c.dia + horizonte < inicioPrueba);
  const prueba = muestra.filter((c) => c.dia >= inicioPrueba);
  if (pasado.length < 1000 || prueba.length < 100) return null;
  const modelo = entrenar(pasado);
  const objetivo = 1.1;
  const base = pasado.filter((c) => c.max >= objetivo).length / pasado.length;
  let error = 0;
  let errorBase = 0;
  for (const c of prueba) {
    const { maximos } = modelo.grupos[grupoDe(modelo.bordes, c.cambio)];
    const p = maximos.filter((m) => m >= objetivo).length / maximos.length;
    const real = c.max >= objetivo ? 1 : 0;
    error += (p - real) ** 2;
    errorBase += (base - real) ** 2;
  }
  return {
    casos: prueba.length,
    brier: redondear(error / prueba.length),
    brierSinModelo: redondear(errorBase / prueba.length),
  };
}

const todos = await descargarHistoricos((hechos, total) => {
  if (hechos % 100 === 0) console.log(`  ${hechos}/${total}`);
});
const historicos = todos.filter((h) => !h.entrenador);
const banquillo = todos.filter((h) => h.entrenador);

const modelos = {};
const baratos = {};
const entrenadores = {};
for (const h of HORIZONTES) {
  const muestra = casos(historicos, h, (v) => v >= VALOR_MINIMO);
  if (muestra.length < 5000) throw new Error(`Muy pocos casos a ${h} días: ${muestra.length}`);
  modelos[h] = { ...entrenar(muestra), validacion: validar(muestra, h) };
  console.log(`${h} días: ${muestra.length} casos, validación`, modelos[h].validacion);
  baratos[h] = entrenar(casos(historicos, h, (v) => v < VALOR_MINIMO));
  entrenadores[h] = entrenar(casos(banquillo, h, () => true), GRUPOS_ENTRENADORES);
}

const jugadores = {};
for (const { id, entrenador, valores } of todos) {
  let max = valores[0];
  let min = valores[0];
  for (const v of valores) {
    if (v.valor > max.valor) max = v;
    if (v.valor < min.valor) min = v;
  }
  jugadores[id] = {
    hasta: valores.at(-1).fecha,
    valores: valores.slice(-DIAS_GRAFICO).map((v) => v.valor),
    max: [max.valor, max.fecha],
    min: [min.valor, min.fecha],
    ...(entrenador && { entrenador }),
  };
}

writeFileSync(
  SALIDA,
  JSON.stringify({ actualizadoEn: new Date().toISOString(), valorMinimo: VALOR_MINIMO, modelos, baratos, entrenadores, jugadores })
);
// No se comitea (pesa cerca de 1 MB y cambia entero cada día): solo se publica con la web.
writeFileSync(new URL("../public/valores.json", import.meta.url), JSON.stringify(valoresDiarios(todos)));
console.log(`Guardado: ${todos.length} jugadores, ${banquillo.length} de ellos entrenadores`);
