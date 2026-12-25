import type { Operaciones, Rapidez } from "../worker/src/saldos";
import { diaDe, type SaldoRival, type ValoresDiarios } from "../worker/src/saldos.ts";

/**
 * Perfil de cada mánager con todos sus fichajes de la temporada.
 *
 * Suerte o estrategia: se compara lo que cambia de valor cada fichaje en 7 días con lo
 * que cambian de media los jugadores de valor parecido en esos mismos días. Se junta por
 * semanas, porque los fichajes de una misma semana suben y bajan a la vez, y se mira si
 * la ventaja se repite. 50 es lo que saldría fichando al azar.
 */

const DIA_MS = 86_400_000;
const MES_MS = 30 * DIA_MS;
const HORIZONTE = 7;
const MIN_FICHAJES = 15;
const MIN_SEMANAS = 6;
const JORNADAS_FORMA = 5;

export type Historial = Record<string, { nombre: string; puntos: (number | null)[] }>;

export type Fichaje = {
  equipo: string;
  jugador: string;
  en: number;
  precio: number;
  /** Equipo que lo vendió; null si fue LaLiga. */
  de: string | null;
  salida: { en: number; importe: number; a: string | null } | null;
};

export type FichajeDetallado = Fichaje & {
  nombre: string;
  /** De las jornadas que empezaron siendo suyo, lo alineara o no. */
  puntos: number;
  /** Venta (o valor de hoy) menos precio y lo que se le ve gastado en la cláusula. */
  resultado: number | null;
};

export type Nivel = "Peligroso" | "A vigilar" | "No peligroso";

export type Perfil = {
  equipoId: string;
  peligro: number;
  nivel: Nivel;
  /** Nota de 0 a 100 dentro de la liga en cada cosa; null si no hay datos. */
  notas: { titulo: string; nota: number | null }[];
  ultimos: FichajeDetallado[];
  total: { fichajes: number; conResultado: number; enPositivo: number; resultado: number };
  /** 0–100; null con pocos fichajes. */
  estrategia: number | null;
  /** Ventaja media en 7 días sobre jugadores parecidos: 0,02 es un 2 %. */
  ventaja: number | null;
  forma: number | null;
  /** Sobre el valor, lo que cubre 8 de cada 10 de las pujas que ganó a LaLiga en 60 días. */
  pujaAlta: number | null;
  aManagersMes: number;
  aMi: number;
  diasMediana: number | null;
  /** Lo que tarda en robar a quien se abre; null con un Worker anterior o sin robos. */
  rapidez: Rapidez | null;
  puntos: number | null;
  dinero: number | null;
};

const media = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
const cuantil = (ns: number[], q: number) => [...ns].sort((a, b) => a - b)[Math.min(ns.length - 1, Math.floor(q * ns.length))];

export function reconstruirFichajes(movimientos: Operaciones["movimientos"]): Fichaje[] {
  const fichajes: Fichaje[] = [];
  const actual = new Map<string, Fichaje>();
  for (const m of [...movimientos].sort((a, b) => a.en - b.en)) {
    const previo = actual.get(m.jugador);
    if (previo && previo.equipo === m.de) previo.salida = { en: m.en, importe: m.importe, a: m.a };
    actual.delete(m.jugador);
    if (!m.a) continue;
    const f: Fichaje = { equipo: m.a, jugador: m.jugador, en: m.en, precio: m.importe, de: m.de, salida: null };
    fichajes.push(f);
    actual.set(m.jugador, f);
  }
  return fichajes;
}

/** Probabilidad de quedar por debajo de z en una normal (Abramowitz y Stegun 26.2.17). */
function normal(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const cola =
    Math.exp((-z * z) / 2) * 0.3989422804 *
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - cola : cola;
}

/** Cambio medio en 7 días, desde cada día, de los jugadores que valen entre la mitad y el doble. */
export function crearReferencia(v: ValoresDiarios) {
  const porDia = new Map<number, { valor: number; cambio: number }[]>();
  const series = Object.values(v.valores);
  return (dia: number, valor: number): number | null => {
    let filas = porDia.get(dia);
    if (!filas) {
      filas = series.flatMap((s) => {
        const a = s[dia];
        const b = s[dia + HORIZONTE];
        return a && b ? [{ valor: a, cambio: b / a - 1 }] : [];
      });
      porDia.set(dia, filas);
    }
    const parecidos = filas.filter((f) => f.valor >= valor / 2 && f.valor <= valor * 2);
    return parecidos.length >= 10 ? media(parecidos.map((f) => f.cambio)) : null;
  };
}

export function medirEstrategia(
  fichajes: Pick<Fichaje, "jugador" | "en">[],
  v: ValoresDiarios,
  referencia = crearReferencia(v)
): { estrategia: number | null; ventaja: number | null } {
  const semanas = new Map<number, { extra: number; valor: number }>();
  let n = 0;
  for (const f of fichajes) {
    const dia = diaDe(v, f.en);
    const antes = v.valores[f.jugador]?.[dia];
    const despues = v.valores[f.jugador]?.[dia + HORIZONTE];
    const normalidad = antes ? referencia(dia, antes) : null;
    if (!antes || !despues || normalidad === null) continue;
    const s = semanas.get(Math.floor(dia / 7)) ?? { extra: 0, valor: 0 };
    s.extra += despues - antes * (1 + normalidad);
    s.valor += antes;
    semanas.set(Math.floor(dia / 7), s);
    n++;
  }
  if (n < MIN_FICHAJES || semanas.size < MIN_SEMANAS) return { estrategia: null, ventaja: null };
  const s = [...semanas.values()];
  const xs = s.map((x) => x.extra / x.valor);
  const m = media(xs);
  const error = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1) / xs.length);
  const t = error ? m / error : 0;
  // Con pocas semanas la t engaña más que una normal: se corrige antes de pasarla a probabilidad.
  const gl = xs.length - 1;
  const z = (t * (1 - 1 / (4 * gl))) / Math.sqrt(1 + (t * t) / (2 * gl));
  return {
    estrategia: Math.round(100 * normal(z)),
    ventaja: s.reduce((a, x) => a + x.extra, 0) / s.reduce((a, x) => a + x.valor, 0),
  };
}

/** Puesto dentro de la liga: 100 el que más, 0 el que menos; los empates comparten. */
function notas(valores: (number | null)[]): (number | null)[] {
  const hay = valores.filter((x): x is number => x !== null);
  if (hay.length < 2) return valores.map(() => null);
  return valores.map((x) =>
    x === null
      ? null
      : Math.round((100 * (hay.filter((y) => y < x).length + (hay.filter((y) => y === x).length - 1) / 2)) / (hay.length - 1))
  );
}

export const nivelDe = (peligro: number): Nivel =>
  peligro >= 65 ? "Peligroso" : peligro >= 40 ? "A vigilar" : "No peligroso";

export function crearPerfiles(p: {
  operaciones: Operaciones;
  equipos: { id: string; puntos: number | null }[];
  jugadores: { id: string; equipoId: string; nombre: string; clausula: number | null; valor: number | null }[];
  saldos: SaldoRival[];
  rapidez?: Record<string, Rapidez> | null;
  miEquipo: string;
  valores: ValoresDiarios;
  historial: Historial;
  /** Comienzo de cada jornada. */
  inicios: Record<string, string>;
  ahora: number;
}): Perfil[] {
  const { valores: v, ahora } = p;
  const fichajes = reconstruirFichajes(p.operaciones.movimientos);
  const referencia = crearReferencia(v);
  const plantilla = new Map(p.jugadores.map((j) => [`${j.equipoId}/${j.id}`, j]));
  const inicios = Object.entries(p.inicios).map(([n, f]) => ({ n: Number(n), en: Date.parse(f) })).filter((j) => j.en < ahora);
  const jornadas = Object.keys(p.operaciones.jornadas).map(Number).sort((a, b) => b - a).slice(0, JORNADAS_FORMA);

  const detallar = (f: Fichaje): FichajeDetallado => {
    const j = f.salida ? undefined : plantilla.get(`${f.equipo}/${f.jugador}`);
    const serie = v.valores[f.jugador] ?? [];
    const dia = diaDe(v, f.en);
    // La cláusula sigue sola al valor: solo se pagó lo que pase de lo que valía al desbloquearse.
    const sinPagar = Math.max(f.precio, 1e6, (serie[dia + 14] ?? 0) * 1000);
    const subida = j?.clausula && j.clausula > (j.valor ?? 0) ? Math.max(0, j.clausula - sinPagar) / 2 : 0;
    const fin = f.salida?.importe ?? j?.valor ?? (serie.at(-1) ? serie.at(-1)! * 1000 : null);
    const hasta = f.salida?.en ?? ahora;
    const puntos = p.historial[f.jugador]?.puntos ?? [];
    return {
      ...f,
      nombre: p.historial[f.jugador]?.nombre ?? j?.nombre ?? "Jugador que ya no está",
      puntos: inicios.reduce((s, i) => s + (i.en >= f.en && i.en < hasta ? (puntos[i.n - 1] ?? 0) : 0), 0),
      resultado: fin === null ? null : fin - f.precio - subida,
    };
  };

  const base = p.equipos.map(({ id, puntos }) => {
    const suyos = fichajes.filter((f) => f.equipo === id).sort((a, b) => b.en - a.en).map(detallar);
    const conResultado = suyos.filter((f) => f.resultado !== null);
    const recientes = suyos.flatMap((f) => {
      const valor = v.valores[f.jugador]?.[diaDe(v, f.en)];
      return f.de === null && valor && ahora - f.en < 2 * MES_MS ? [f.precio / (valor * 1000) - 1] : [];
    });
    const dias = suyos.flatMap((f) => (f.salida ? [(f.salida.en - f.en) / DIA_MS] : []));
    const enForma = jornadas.flatMap((n) => p.operaciones.jornadas[n][id] ?? []);
    const s = p.saldos.find((x) => x.equipoId === id);
    return {
      equipoId: id,
      puntos,
      ultimos: suyos.slice(0, 10),
      total: {
        fichajes: suyos.length,
        conResultado: conResultado.length,
        enPositivo: conResultado.filter((f) => f.resultado! > 0).length,
        resultado: conResultado.reduce((n, f) => n + f.resultado!, 0),
      },
      ...medirEstrategia(suyos, v, referencia),
      forma: enForma.length ? media(enForma) : null,
      pujaAlta: recientes.length >= 5 ? cuantil(recientes, 0.8) : null,
      aManagersMes: suyos.filter((f) => f.de && ahora - f.en < MES_MS).length,
      aMi: suyos.filter((f) => f.de && f.de === p.miEquipo).length,
      rapidez: p.rapidez?.[id] ?? null,
      diasMediana: dias.length ? cuantil(dias, 0.5) : null,
      dinero: !s ? null : (s.probable?.medio ?? (s.min + s.max) / 2),
    };
  });
  // El equipo propio no se puntúa: aquí importa cuál de los rivales es más peligroso.
  const rivales = base.filter((b) => b.equipoId !== p.miEquipo);
  const criterios: [string, number, (b: (typeof base)[number]) => number | null][] = [
    ["Forma (5 últimas jornadas)", 25, (b) => b.forma],
    ["Clasificación", 15, (b) => b.puntos],
    ["Acierto al fichar", 25, (b) => b.ventaja],
    ["Fichajes a mánagers en 30 días", 20, (b) => b.aManagersMes],
    ["Dinero estimado", 15, (b) => b.dinero],
  ];
  const columnas = criterios.map(([titulo, peso, valor]) => ({ titulo, peso, notas: notas(rivales.map(valor)) }));
  return rivales
    .map((b, i) => {
      const hay = columnas.filter((c) => c.notas[i] !== null);
      const peso = hay.reduce((n, c) => n + c.peso, 0);
      const peligro = peso ? Math.round(hay.reduce((n, c) => n + c.peso * c.notas[i]!, 0) / peso) : 0;
      return { ...b, peligro, nivel: nivelDe(peligro), notas: columnas.map((c) => ({ titulo: c.titulo, nota: c.notas[i] })) };
    })
    .sort((a, b) => b.peligro - a.peligro);
}
