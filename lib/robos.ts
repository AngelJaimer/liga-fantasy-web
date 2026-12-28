import type { DatosLiga, EnMercado, JugadorLiga, Semana } from "../worker/src/laliga";
import { sinTildes } from "./formato.ts";
import { umbralOferta } from "./ventas.ts";

type Grupo = { casos: number; mediana: number;
  /** Faltan en las proyecciones publicadas antes de añadir el riesgo. */
  cae?: number;
  peor?: number; maximos: number[];
  /** La mejor oferta de LaLiga en el plazo. Falta en las proyecciones antiguas. */
  ofertas?: number[] };
type Modelo = { bordes: number[]; grupos: Grupo[] };
type Modelos = Record<"7" | "14" | "30", Modelo>;

export type Tendencia = {
  hasta: string;
  /** Un valor por día, el último es el de `hasta`. */
  valores: number[];
  max: [number, string];
  min: [number, string];
  entrenador?: boolean;
};

export type Proyecciones = {
  actualizadoEn: string;
  /** Desde aquí se usa `modelos`; por debajo, `baratos`. */
  valorMinimo: number;
  modelos: Modelos;
  /** Con menos aciertos que el principal. Faltan en las proyecciones antiguas. */
  baratos?: Modelos;
  entrenadores?: Modelos;
  jugadores: Record<string, Tendencia>;
};

/** Valor central estimado a 7, 14 y 30 días. */
export type Proyeccion = Record<7 | 14 | 30, number>;

export type Robo = {
  jugador: JugadorLiga;
  clausula: number;
  /** Lo que se espera pagar cuando se abra: la cláusula nunca está por debajo del valor. */
  pagaras: number;
  /** Cuánto cuesta la cláusula por encima del valor (0.2 = 20 % más cara). */
  sobrecoste: number;
  cambioDiario: number | null;
  proyeccion: Proyeccion | null;
  /**
   * Probabilidad (0-1) de que alguna oferta de LaLiga llegue a la cláusula en ese plazo.
   * El principal es 14 días: lo que dura el bloqueo de una cláusula.
   */
  prob7: number | null;
  prob14: number | null;
  casos: number;
  tendencia: Tendencia | null;
};

const DIA_MS = 86_400_000;
export const NO_JUEGA = ["injured", "suspended", "out_of_league"];

/** Momento (ms) desde el que se puede pagar la cláusula; 0 si ya se puede. */
export function abreEn(j: JugadorLiga, ahora: number): number {
  const fin = Math.max(
    j.bloqueadaHasta ? Date.parse(j.bloqueadaHasta) : 0,
    j.blindadoHasta ? Date.parse(j.blindadoHasta) : 0
  );
  return fin > ahora ? fin : 0;
}

/** El juego no deja pagar cláusulas en las 24 h previas al inicio de una jornada. */
export function ventanaCerradaHasta(semana: Semana | null, ahora: number): number | null {
  if (!semana?.empieza) return null;
  const inicio = Date.parse(semana.empieza);
  return ahora < inicio && inicio - ahora <= DIA_MS ? inicio : null;
}

function grupoDe(modelo: Modelo, cambio: number): Grupo {
  const i = modelo.bordes.findIndex((b) => cambio < b);
  return modelo.grupos[i === -1 ? modelo.bordes.length : i];
}

function probabilidad(grupo: Grupo, multiplo: number): number | null {
  const topes = grupo.ofertas ?? grupo.maximos;
  if (topes.length === 0 || (!grupo.ofertas && multiplo <= 1)) return multiplo <= 1 ? 1 : null;
  return topes.filter((m) => m >= multiplo).length / topes.length;
}

function ultimoCambio(t: Tendencia | null): number | null {
  const [previo, ultimo] = t?.valores.slice(-2) ?? [];
  return previo && ultimo ? ultimo / previo - 1 : null;
}

/** El de los que se mueven como él; undefined si no hay. */
const modelosDe = (p: Proyecciones, j: { id: string; valor: number }): Modelos | undefined =>
  p.jugadores[j.id]?.entrenador ? p.entrenadores : j.valor < p.valorMinimo ? p.baratos : p.modelos;

/** Para dar consejos: sin los entrenadores ni los que valen tan poco que no cambian nada. */
export const soloSeguros = (p: Proyecciones): Proyecciones => ({ ...p, baratos: undefined, entrenadores: undefined });

function proyectar(modelos: Modelos, valor: number, cambio: number): Proyeccion {
  const a = (dias: 7 | 14 | 30) => valor * grupoDe(modelos[dias], cambio).mediana;
  return { 7: a(7), 14: a(14), 30: a(30) };
}

/** Valor esperado dentro de unos días, en línea recta entre las proyecciones. */
export function valorDentroDe(dias: number, hoy: number, p: Proyeccion): number {
  return dias <= 7 ? hoy + ((p[7] - hoy) * dias) / 7 : p[7] + ((p[14] - p[7]) * (Math.min(dias, 14) - 7)) / 7;
}

/** Sin `ahora`, se evalúa como si ya se pudiera pagar. */
export function evaluarRobo(jugador: JugadorLiga, p: Proyecciones | null, ahora?: number): Robo | null {
  const { clausula, valor } = jugador;
  if (!clausula || !valor) return null;
  const tendencia = p?.jugadores[jugador.id] ?? null;
  const cambioDiario = ultimoCambio(tendencia);
  const multiplo = clausula / valor;
  const robo: Robo = {
    jugador,
    clausula,
    pagaras: clausula,
    sobrecoste: multiplo - 1,
    cambioDiario,
    proyeccion: null,
    prob7: multiplo <= 1 ? 1 : null,
    prob14: multiplo <= 1 ? 1 : null,
    casos: 0,
    tendencia,
  };
  const modelos = p && modelosDe(p, jugador);
  if (!modelos || cambioDiario === null) return robo;
  const g14 = grupoDe(modelos["14"], cambioDiario);
  const proyeccion = proyectar(modelos, valor, cambioDiario);
  const abre = ahora === undefined ? 0 : abreEn(jugador, ahora);
  return {
    ...robo,
    proyeccion,
    pagaras: abre ? Math.max(clausula, Math.round(valorDentroDe((abre - ahora!) / DIA_MS, valor, proyeccion))) : clausula,
    prob7: probabilidad(grupoDe(modelos["7"], cambioDiario), multiplo),
    prob14: probabilidad(g14, multiplo),
    casos: g14.casos,
  };
}

/** Valor que en 14 días solo supera el `1 - p` de los casos parecidos. */
export function maximoEn14(j: JugadorLiga, p: Proyecciones, cuantil: number): number | null {
  const cambio = ultimoCambio(p.jugadores[j.id] ?? null);
  const modelos = modelosDe(p, j);
  if (cambio === null || !modelos) return null;
  const { maximos } = grupoDe(modelos["14"], cambio);
  return maximos.length ? j.valor * maximos[Math.floor(cuantil * (maximos.length - 1))] : null;
}

export type Riesgo = { dias: 7 | 14; prob: number; perdida: number };

/** Riesgo de quedarse a un jugador: probabilidad de que valga menos y pérdida en el peor 10% de los casos. */
export function riesgoDePerder(j: JugadorLiga, p: Proyecciones | null): Riesgo[] {
  const cambio = ultimoCambio(p?.jugadores[j.id] ?? null);
  const modelos = p && modelosDe(p, j);
  if (cambio === null || !modelos) return [];
  return ([7, 14] as const).flatMap((dias) => {
    const { cae, peor } = grupoDe(modelos[dias], cambio);
    return cae === undefined || peor === undefined
      ? []
      : [{ dias, prob: cae, perdida: Math.max(0, j.valor * (1 - peor)) }];
  });
}

export type Orden = "prob" | "margen" | "sobrecoste" | "clausula";

export type Filtros = {
  miEquipo: string;
  /** Solo los de ese mánager; vacío = todos los rivales. */
  equipoId: string;
  /** Parte del nombre, sin importar tildes ni mayúsculas. */
  nombre: string;
  posicion: string;
  clausulaMax: number | null;
  probMin: number;
  /** Días como mucho hasta que se pueda pagar; null = da igual. */
  abreEnDias: number | null;
  orden: Orden;
};

/**
 * LaLiga ofrece cada día entre un 10 % menos y un 10 % más del valor, y se puede esperar a una
 * buena. En 727 ventas reales se cobró de media un 4,8 % más.
 */
const VENTA_NORMAL = 1.05;
const VENTA_MAXIMA = 1.1;
/** Lo que se suele cobrar al vender a LaLiga a quien vale `valor`. */
export const alVender = (valor: number) => valor * VENTA_NORMAL;

/** Lo que se ganaría vendiéndolo a LaLiga dentro de 14 días, pagando lo que cueste al abrirse. */
export function margen(r: Robo): number | null {
  return r.proyeccion === null ? null : alVender(r.proyeccion[14]) - r.pagaras;
}

/** Margen potencial: lo mismo, si toca la oferta más alta que hace LaLiga. */
export function margenMaximo(r: Robo): number | null {
  return r.proyeccion === null ? null : r.proyeccion[14] * VENTA_MAXIMA - r.pagaras;
}

/** Lo que tiene que ganar, sobre lo que cuesta, para que compense. */
export const GANANCIA_MINIMA = 0.03;
const GANANCIA_CHOLLO = 0.1;
/** Con menos, aunque el porcentaje sea alto, no cambia nada. */
const GANANCIA_SUELO = 100_000;

export type Precio = "chollo" | "bueno";

/** Si sale a cuenta pagar su cláusula cuando se abra, contando con que se recupere al menos la mitad de las veces. */
export function precioDe(r: Robo): Precio | null {
  const gana = margen(r);
  if (gana === null || gana < GANANCIA_SUELO || (r.prob14 ?? 0) < 0.5) return null;
  const parte = gana / r.pagaras;
  return parte >= GANANCIA_CHOLLO ? "chollo" : parte >= GANANCIA_MINIMA ? "bueno" : null;
}

export function buscarRobos(
  datos: DatosLiga,
  p: Proyecciones | null,
  f: Filtros,
  ahora: number
): Robo[] {
  const nulosAlFinal = (n: number | null) => n ?? -Infinity;
  const clave: Record<Orden, (r: Robo) => number> = {
    prob: (r) => nulosAlFinal(r.prob14),
    margen: (r) => nulosAlFinal(margenMaximo(r)),
    sobrecoste: (r) => -r.sobrecoste,
    clausula: (r) => -r.clausula,
  };
  const comparar = (a: number, b: number) => (a === b ? 0 : b > a ? 1 : -1);
  const palabras = sinTildes(f.nombre).split(/\s+/).filter(Boolean);
  return datos.jugadores
    .filter((j) => j.equipoId !== f.miEquipo && (!f.equipoId || j.equipoId === f.equipoId))
    .filter((j) => palabras.every((p) => sinTildes(j.nombre).includes(p)))
    .filter((j) => !f.posicion || j.posicion === f.posicion)
    .filter((j) => f.abreEnDias === null || abreEn(j, ahora) <= ahora + f.abreEnDias * DIA_MS)
    .flatMap((j) => evaluarRobo(j, p, ahora) ?? [])
    .filter((r) => f.clausulaMax === null || r.clausula <= f.clausulaMax)
    .filter((r) => f.probMin === 0 || (r.prob14 ?? 0) >= f.probMin)
    .sort(
      (a, b) =>
        comparar(clave[f.orden](a), clave[f.orden](b)) ||
        comparar(nulosAlFinal(margen(a)), nulosAlFinal(margen(b)))
    );
}

export type Oferta = {
  jugador: EnMercado;
  cambioDiario: number | null;
  proyeccion: Proyeccion | null;
  /** La última oferta de LaLiga dentro del plazo y su valor esperado entonces; null si no da tiempo o no se sabe. */
  venta: { en: number; valor: number } | null;
  /**
   * Lo que se recuperaría vendiéndolo a LaLiga dentro del plazo: pagando más, se espera perder.
   * 0 = no compensa ni con la puja mínima; null = no hay datos para estimarlo.
   */
  puja: number | null;
  tendencia: Tendencia | null;
};

/** Hasta cuándo se piensa tener: un mal partido puede cambiar la tendencia. */
export type Plazo = "partido" | "7" | "14";

/** La primera oferta llega un día después de comprarlo, y luego una al día. */
function ultimaOferta(j: EnMercado, limite: number, ahora: number) {
  const compra = j.cierra ? Date.parse(j.cierra) : ahora;
  const cuantas = Math.max(0, Math.floor((limite - 1 - compra) / DIA_MS));
  return { cuantas, en: compra + cuantas * DIA_MS };
}

/**
 * Ofertas aún abiertas, primero las que más margen dejan sobre el precio de salida. Con el plazo
 * "partido", `partidoDe` dice cuándo juega cada uno.
 */
export function evaluarMercado(
  mercado: EnMercado[],
  p: Proyecciones | null,
  ahora: number,
  plazo: Plazo = "14",
  partidoDe: (id: string) => number | null = () => null
): Oferta[] {
  // La puja mínima es el valor, aunque el precio de salida sea menor.
  const minimo = (j: EnMercado) => Math.max(j.precio ?? 0, j.valor);
  const margenPuja = (o: Oferta) => (o.puja === null ? -2 : o.puja === 0 ? -1 : o.puja / minimo(o.jugador) - 1);
  return mercado
    .filter((j) => !j.cierra || Date.parse(j.cierra) > ahora)
    .map((jugador): Oferta => {
      const tendencia = p?.jugadores[jugador.id] ?? null;
      const cambioDiario = ultimoCambio(tendencia);
      const oferta: Oferta = { jugador, cambioDiario, proyeccion: null, venta: null, puja: null, tendencia };
      const modelos = p && modelosDe(p, jugador);
      if (!modelos || cambioDiario === null) return oferta;
      if (grupoDe(modelos["14"], cambioDiario).casos === 0) return oferta;
      const proyeccion = proyectar(modelos, jugador.valor, cambioDiario);
      const partido = plazo === "partido" ? partidoDe(jugador.id) : null;
      if (plazo === "partido" && partido === null) return { ...oferta, proyeccion };
      const { cuantas, en } = partido === null
        ? { cuantas: Number(plazo), en: ahora + Number(plazo) * DIA_MS }
        : ultimaOferta(jugador, partido, ahora);
      if (cuantas === 0) return { ...oferta, proyeccion, puja: 0 };
      const valor = valorDentroDe((en - ahora) / DIA_MS, jugador.valor, proyeccion);
      // Con pocas ofertas entre las que elegir, no se llega a cobrar lo normal.
      const puja = Math.min(alVender(valor), valor * umbralOferta(cuantas));
      return { ...oferta, proyeccion, venta: { en, valor }, puja: puja >= minimo(jugador) ? puja : 0 };
    })
    .sort((a, b) => margenPuja(b) - margenPuja(a));
}

/** Jugadores cuya cláusula está bloqueada, el que antes se abre primero. */
export function cuentaAtras(datos: DatosLiga, ahora: number) {
  return datos.jugadores
    .map((jugador) => ({ jugador, abre: abreEn(jugador, ahora) }))
    .filter((x) => x.abre > 0)
    .sort((a, b) => a.abre - b.abre || b.jugador.valor - a.jugador.valor);
}

export function textoRestante(ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return `${d} d ${h} h`;
  return h > 0 ? `${h} h ${min % 60} min` : `${min} min`;
}
