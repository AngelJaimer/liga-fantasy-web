import type { DatosLiga, JugadorLiga, Semana } from "../worker/src/laliga";

type Grupo = { casos: number; mediana: number; maximos: number[] };
type Modelo = { bordes: number[]; grupos: Grupo[] };

export type Tendencia = {
  hasta: string;
  /** Un valor por día, el último es el de `hasta`. */
  valores: number[];
  max: [number, string];
  min: [number, string];
};

export type Proyecciones = {
  actualizadoEn: string;
  valorMinimo: number;
  modelos: Record<"14" | "30", Modelo>;
  jugadores: Record<string, Tendencia>;
};

export type Robo = {
  jugador: JugadorLiga;
  clausula: number;
  /** Cuánto cuesta la cláusula por encima del valor (0.2 = 20 % más cara). */
  sobrecoste: number;
  cambioDiario: number | null;
  /** Valor central estimado a 30 días. */
  proyeccion30: number | null;
  /** Probabilidad (0-1) de que el valor llegue a la cláusula en ese plazo. */
  prob14: number | null;
  prob30: number | null;
  casos: number;
  tendencia: Tendencia | null;
};

const DIA_MS = 86_400_000;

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
  if (multiplo <= 1) return 1;
  if (grupo.maximos.length === 0) return null;
  return grupo.maximos.filter((m) => m >= multiplo).length / grupo.maximos.length;
}

export function evaluarRobo(jugador: JugadorLiga, p: Proyecciones | null): Robo | null {
  const { clausula, valor } = jugador;
  if (!clausula || !valor) return null;
  const tendencia = p?.jugadores[jugador.id] ?? null;
  const [previo, ultimo] = tendencia?.valores.slice(-2) ?? [];
  const cambioDiario = previo && ultimo ? ultimo / previo - 1 : null;
  const multiplo = clausula / valor;
  const robo: Robo = {
    jugador,
    clausula,
    sobrecoste: multiplo - 1,
    cambioDiario,
    proyeccion30: null,
    prob14: multiplo <= 1 ? 1 : null,
    prob30: multiplo <= 1 ? 1 : null,
    casos: 0,
    tendencia,
  };
  if (!p || cambioDiario === null || valor < p.valorMinimo) return robo;
  const g14 = grupoDe(p.modelos["14"], cambioDiario);
  const g30 = grupoDe(p.modelos["30"], cambioDiario);
  return {
    ...robo,
    proyeccion30: valor * g30.mediana,
    prob14: probabilidad(g14, multiplo),
    prob30: probabilidad(g30, multiplo),
    casos: g30.casos,
  };
}

export type Orden = "prob" | "margen" | "sobrecoste" | "clausula";

export type Filtros = {
  miEquipo: string;
  posicion: string;
  clausulaMax: number | null;
  probMin: number;
  /** Días como mucho hasta que se pueda pagar; null = da igual. */
  abreEnDias: number | null;
  orden: Orden;
};

export function margen(r: Robo): number | null {
  return r.proyeccion30 === null ? null : r.proyeccion30 - r.clausula;
}

export function buscarRobos(
  datos: DatosLiga,
  p: Proyecciones | null,
  f: Filtros,
  ahora: number
): Robo[] {
  const nulosAlFinal = (n: number | null) => n ?? -Infinity;
  const clave: Record<Orden, (r: Robo) => number> = {
    prob: (r) => nulosAlFinal(r.prob30),
    margen: (r) => nulosAlFinal(margen(r)),
    sobrecoste: (r) => -r.sobrecoste,
    clausula: (r) => -r.clausula,
  };
  const comparar = (a: number, b: number) => (a === b ? 0 : b > a ? 1 : -1);
  return datos.jugadores
    .filter((j) => j.equipoId !== f.miEquipo)
    .filter((j) => !f.posicion || j.posicion === f.posicion)
    .filter((j) => f.abreEnDias === null || abreEn(j, ahora) <= ahora + f.abreEnDias * DIA_MS)
    .flatMap((j) => evaluarRobo(j, p) ?? [])
    .filter((r) => f.clausulaMax === null || r.clausula <= f.clausulaMax)
    .filter((r) => f.probMin === 0 || (r.prob30 ?? 0) >= f.probMin)
    .sort(
      (a, b) =>
        comparar(clave[f.orden](a), clave[f.orden](b)) ||
        comparar(nulosAlFinal(margen(a)), nulosAlFinal(margen(b)))
    );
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
