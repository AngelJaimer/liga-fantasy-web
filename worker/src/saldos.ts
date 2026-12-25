/**
 * Saldo estimado de cada mánager a partir del tablón de la liga.
 *
 * La API solo enseña el saldo propio, pero el tablón publica casi todo el dinero
 * que se mueve. Lo que no publica obliga a dar un rango:
 *  - la recompensa diaria (hasta 400.000 € al día en una liga premium, si se cobra): sube el máximo;
 *  - las subidas de cláusula (cuestan la mitad de lo que suben): bajan el mínimo;
 *  - la compensación inicial por una plantilla floja: solo se descubre cuando un
 *    mánager paga una cláusula que no cabía en la estimación.
 *  - los traspasos entre mánagers: el tablón no dice si fue la cláusula o una oferta
 *    aceptada. Desde que se vigila la liga se sabe por la última cláusula vista; en los
 *    anteriores, lo que pagaron de más puede ser una subida o no serlo.
 * Con un saldo real conocido (`partidas`) se cuenta desde él y casi no hay rango.
 *
 * Otras reglas estrechan el rango: quien puntuó en una jornada no estaba en negativo al
 * empezarla, quien no puntuó «debido a saldo negativo» sí lo estaba (lo publica el tablón), y en las 24 horas anteriores no se pueden pagar cláusulas.
 *
 * Cómo va la cláusula, medido con 253 jugadores ya desbloqueados que cambiaron de mánager
 * en una liga real (ninguno se pagó por debajo, 125 al euro): es lo mayor de su base y lo que
 * vale el jugador ese día, y baja con él. La base es el precio pagado, con un mínimo de 1 M; en
 * la plantilla inicial, 5/3 de su valor. Subirla cuesta la mitad de lo que sube, desde la que
 * tenga ese día. Así que lo que sube sola siguiendo al valor no lo paga nadie.
 */

import type { Abiertas, Evidencia, Nivel, Probable } from "./estimacion";

const INICIAL = 100_000_000;
const CLAUSULA_MINIMA = 1_000_000;
const DIA_MS = 86_400_000;
const HORA_MS = 3_600_000;
/** Las cláusulas se cierran este tiempo antes de cada jornada. */
const CIERRE_MS = DIA_MS;
const BLOQUEO_MS = 14 * DIA_MS;
/** Lo que dura un blindaje: el doble en las ligas premium. */
const MINUTO_MS = 60_000;
const BLINDAJE_MS = { normal: DIA_MS, premium: 2 * DIA_MS };
/** El cupo de blindajes vuelve al cerrarse la jornada; los premios llegan algo después. */
const CIERRE_A_PREMIOS_MS = 1.5 * 3_600_000;
/** Para pujar se puede deber hasta esta parte de lo que vale la plantilla. */
export const DEUDA_MAXIMA = 0.2;
/** Holgura por lo que cambia el valor entre la puja y el fichaje. */
const HOLGURA_DEUDA = 1.05;

const TRASPASO = 1;
const CESION = 2;
const BLINDAJE = 4;
const ALTA = 9;
const COMPRA = 31;
const VENTA = 33;
const PUNTOS = 6;
const SIN_PUNTUAR_POR_DEUDA = 8;
/** Se activa una función premium, o la liga entera pasa a serlo. */
const PASO_A_PREMIUM = [13, 14, 15, 16, 17, 18, 19];
/** Once ideal (12 y 20) y ajustes: siempre ingresos de user1. */
const OTROS_INGRESOS = [12, 20, 21, 22, 23, 24];

export type Movimiento = {
  id: string;
  tipo: number;
  /** Milisegundos desde época. */
  en: number;
  usuario1: string | null;
  usuario2: string | null;
  jugador: string | null;
  importe: number;
  /** Valor del jugador al ficharlo; de madrugada, cuando cambia, el de antes y el de después. */
  valor?: [number, number];
  /** Lo que valió cada día, desde 3 antes de acabársele el bloqueo hasta 4 después. */
  apertura?: number[];
  /** En una salida, la última cláusula vista antes: solo si ya se vigilaba la liga. */
  clausulaVista?: number;
  /** Lo que valía el jugador en esa lectura. */
  valorVisto?: number;
  /** En una compra a LaLiga, lo que valía entonces la plantilla de quien compra. */
  plantilla?: number;
};

/** public/valores.json de la web: miles de euros por día desde `desde`, con decimales si es `exacto`. */
export type ValoresDiarios = { desde: string; exacto?: boolean; valores: Record<string, (number | null)[]> };

/** Lo que da LaLiga por ver un anuncio, desde un momento. No sale en el tablón. */
export type Recompensa = { en: number; veces: number; normal: number; premium: number };

/**
 * Una vez al día al empezar la temporada. Dos en el parón de selecciones de noviembre y,
 * de nuevo, desde hace un mes: lo ha contado quien juega, así que las fechas son aproximadas.
 */
export const RECOMPENSAS: Recompensa[] = [
  { en: 0, veces: 1, normal: 100_000, premium: 200_000 },
  { en: Date.parse("2026-11-09T00:00:00Z"), veces: 2, normal: 100_000, premium: 200_000 },
  { en: Date.parse("2026-11-18T00:00:00Z"), veces: 1, normal: 100_000, premium: 200_000 },
  { en: Date.parse("2026-11-24T00:00:00Z"), veces: 2, normal: 100_000, premium: 200_000 },
];

/** Desde cuándo es premium la liga: por el tablón o, si nació así, desde siempre. null si no lo es. */
export function premiumDesde(movimientos: Movimiento[], loEsAhora: boolean): number | null {
  const cambios = movimientos.filter((m) => PASO_A_PREMIUM.includes(m.tipo)).map((m) => m.en);
  return cambios.length ? Math.min(...cambios) : loEsAhora ? 0 : null;
}

/** Compras y ventas de toda la liga, por equipo: null es LaLiga. */
export type Operaciones = {
  completo: boolean;
  movimientos: { en: number; jugador: string; de: string | null; a: string | null; importe: number }[];
  /** Puntos de cada equipo en cada jornada cerrada. */
  jornadas: Record<number, Record<string, number>>;
};

export function operacionesDe(movimientos: Movimiento[], usuarios: Record<string, string>): Operaciones["movimientos"] {
  return movimientos.flatMap((m) => {
    if (!m.jugador || ![COMPRA, VENTA, TRASPASO].includes(m.tipo)) return [];
    const uno = (m.usuario1 && usuarios[m.usuario1]) || null;
    const dos = (m.usuario2 && usuarios[m.usuario2]) || null;
    const [de, a] = m.tipo === COMPRA ? [null, uno] : m.tipo === VENTA ? [uno, null] : [dos, uno];
    return [{ en: m.en, jugador: m.jugador, de, a, importe: m.importe }];
  });
}

/** Subida de cláusula vista al comparar dos lecturas de la misma plantilla. */
export type Subida = {
  equipoId: string;
  jugadorId: string;
  en: number;
  coste: number;
  /** Lectura anterior: se pagó entre las dos. */
  desde?: number;
};

/** Saldo real conocido en un momento: lo anterior deja de importar. */
export type Partida = { saldo: number; en: number };

export type Desglose = {
  /** Por los puntos de cada jornada. */
  premios: number;
  /** Once ideal y ajustes. */
  otrosPremios: number;
  ventas: number;
  compras: number;
  vendidoAManagers: number;
  compradoAManagers: number;
  /** Lo gastado en subir cláusulas: mínimo y máximo. */
  subidas: [number, number];
  /** Recompensa diaria si la cobró todas las veces posibles. */
  diarias: number;
};

export type SaldoRival = {
  equipoId: string;
  min: number;
  max: number;
  /** Lo más probable, con su margen. */
  probable?: Probable;
  /** Máximo sin contar que estuvo en negativo, si eso lo baja. */
  sinTope?: number;
  /** Jornadas en las que no puntuó por tener saldo negativo. */
  negativas?: number;
  desglose: Desglose;
  partida: Partida | null;
  habitos?: Habitos;
};

/** Cómo juega cada mánager, medido con lo que se ve de él. */
export type Habitos = {
  /** Los que tiene desde hace más de 14 días. */
  desbloqueados: number;
  /** Cuántos de esos tienen la cláusula subida. */
  subidos: number;
  /** Lo que paga a LaLiga sobre el valor de ese día: 0,05 es un 5 % más. */
  sobreprecio: number | null;
};

/** Una jornada ya empezada y los equipos que puntuaron en ella. */
export type Jornada = { inicio: number; puntuaron: string[] };

export type Saldos = {
  /** false mientras se descarga el historial: sin él no se estima nada. */
  completo: boolean;
  movimientos: number;
  /** ISO del primer movimiento del tablón. */
  desde: string | null;
  equipos: SaldoRival[];
  /** Cláusulas que se sabe seguro que se pagaron, y cuántas cabían en el máximo estimado justo antes. */
  clausulas: { pagadas: number; acertadas: number };
  /** El mismo cálculo con el equipo conectado, frente a su saldo real. */
  control: (Omit<SaldoRival, "equipoId"> & { real: number }) | null;
  /** Tipos de movimiento con dinero que no se saben contar. */
  sinContar?: number[];
  /** El rango propio sin usar el saldo real: dice lo que vale el método con los rivales. */
  sinPartida?: {
    min: number;
    max: number;
    /** Lo que se habría estimado sin mirar el saldo real. */
    probable?: Probable | null;
  } | null;
  /** Parte de las recompensas que se ha visto cobrar al equipo propio, siguiendo su saldo. */
  cobroVisto?: number | null;
  /** Desde cuándo es premium la liga (0, siempre); null si no lo es. */
  premium?: number | null;
};

type Fichado = {
  jugador: string;
  equipo: string;
  en: number;
  /** Con lo que empezó su cláusula: por debajo no baja. */
  base: number;
  apertura: number[];
};
type Cuenta = {
  inicial: number;
  neto: number;
  desde: number;
  /** Dinero inicial de más que se ha tenido que suponer para el máximo y el mínimo. */
  extraMax: number;
  extraMin: number;
  subidasSeguras: number;
  subidasPosibles: number;
  /** Lo que no se sabe de él, para estimar lo más probable. */
  margen: number;
  dudas: { coste: number; huella: Huella; alAbrir: boolean }[];
  ocultas: Evidencia["ocultas"];
  minimos: Evidencia["minimos"];
  /** Mínimos de cuando ya se veían todas las subidas: se miran al final, con las anteriores restadas. */
  pisos: { en: number; importe: number; neto: number; corregir: boolean }[];
  /** Días en los que se le vio hacer algo. */
  activos: Set<string>;
  /** Momentos en que se sabe que estaba en negativo: el neto de entonces y lo subido después. */
  topes: { en: number; saldo: number; neto: number; extra: number; subidas: number; dudas: number; ocultas: number }[];
  premios: number;
  otrosPremios: number;
  ventas: number;
  compras: number;
  vendidoAManagers: number;
  compradoAManagers: number;
};

const enMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
/** Posición de ese día en las series de `v`. */
export const diaDe = (v: ValoresDiarios, en: number) =>
  Math.round((Date.parse(enMadrid.format(en)) - Date.parse(v.desde)) / DIA_MS);

/** El valor cambia de madrugada, sobre las 00:30: hasta la 1 no se sabe cuál de los dos valía. */
const CAMBIO_DE_VALOR_MS = 3_600_000;
const ANTES_DE_ABRIR = 3;
const DIAS_APERTURA = 8;

const euros = (miles: number | null | undefined) => Math.round((miles ?? 0) * 1000);

/** Los valores en torno al día en que se acaba el bloqueo de quien se fichó el día `n`. */
const aperturaDe = (serie: (number | null)[], n: number) => {
  const desde = n + BLOQUEO_MS / DIA_MS - ANTES_DE_ABRIR;
  return serie.slice(desde, desde + DIAS_APERTURA).map(euros);
};

/** Añade a los fichajes lo que valía el jugador ese día y al desbloquearse. */
export function ponerValores(movimientos: Movimiento[], v: ValoresDiarios): Movimiento[] {
  // Con valores redondeados a miles no se distingue una subida pagada de otra que no lo fue.
  if (!v.exacto) return movimientos;
  return movimientos.map((m) => {
    const serie = m.jugador && [COMPRA, TRASPASO].includes(m.tipo) ? v.valores[m.jugador] : undefined;
    if (!serie || m.apertura?.length === DIAS_APERTURA) return m;
    const n = diaDe(v, m.en);
    const delDia = [diaDe(v, m.en - CAMBIO_DE_VALOR_MS), n].flatMap((d) => euros(serie[d]) || []);
    const { id, tipo, en, usuario1, usuario2, jugador, importe, clausulaVista, valorVisto, plantilla } = m;
    return {
      id, tipo, en, usuario1, usuario2, jugador, importe,
      ...(clausulaVista && { clausulaVista }), ...(valorVisto && { valorVisto }), ...(plantilla && { plantilla }),
      ...(delDia.length > 0 && { valor: [Math.min(...delDia), Math.max(...delDia)] as [number, number] }),
      apertura: aperturaDe(serie, n),
    };
  });
}

/**
 * Apunta en cada compra a LaLiga lo que valía la plantilla de quien compraba, que es lo que
 * limita su deuda. Se rehace hacia atrás desde las plantillas de hoy, deshaciendo cada movimiento.
 */
export function ponerPlantillas(
  movimientos: Movimiento[],
  jugadores: { id: string; equipoId: string }[],
  usuarios: Record<string, string>,
  v: ValoresDiarios
): Movimiento[] {
  const plantillas = new Map<string, Set<string>>();
  const de = (usuario: string | null) => {
    const equipo = usuario ? usuarios[usuario] : undefined;
    if (!equipo) return undefined;
    if (!plantillas.has(equipo)) plantillas.set(equipo, new Set());
    return plantillas.get(equipo);
  };
  for (const [usuario, equipo] of Object.entries(usuarios)) {
    for (const j of jugadores) if (j.equipoId === equipo) de(usuario)!.add(j.id);
  }
  const valorEn = (ids: Set<string>, dia: number) =>
    [...ids].reduce((n, id) => n + (v.valores[id]?.[dia] ?? 0) * 1000, 0);
  const valoradas = new Map<string, number>();
  for (const m of [...movimientos].sort((a, b) => b.en - a.en)) {
    if (!m.jugador) continue;
    const uno = de(m.usuario1);
    if (m.tipo === VENTA) uno?.add(m.jugador);
    else if (m.tipo === COMPRA || m.tipo === TRASPASO) {
      uno?.delete(m.jugador);
      if (m.tipo === TRASPASO) de(m.usuario2)?.add(m.jugador);
      else if (uno && !m.plantilla) {
        // La puja pudo ser del día anterior.
        const dia = diaDe(v, m.en);
        const valor = Math.max(valorEn(uno, dia - 1), valorEn(uno, dia));
        if (valor > 0) valoradas.set(m.id, Math.round(valor));
      }
    }
  }
  return movimientos.map((m) => (valoradas.has(m.id) ? { ...m, plantilla: valoradas.get(m.id) } : m));
}

/** Un jugador de la plantilla con la que empezó un equipo. */
export type Inicial = { jugador: string; equipoId: string; en: number; clausula: number; apertura: number[] };

/** Los que un equipo tenía sin haberlos fichado. */
export function plantillasIniciales(
  movimientos: Movimiento[],
  jugadores: { id: string; equipoId: string }[],
  usuarios: Record<string, string>,
  v: ValoresDiarios
): Inicial[] {
  if (!v.exacto) return [];
  const movs = [...movimientos].sort((a, b) => a.en - b.en);
  const altas = new Map(movs.flatMap((m) => (m.tipo === ALTA && m.usuario1 ? [[usuarios[m.usuario1], m.en] as const] : [])));
  const duenos = new Map<string, string | undefined>();
  for (const m of movs) {
    if (!m.jugador || duenos.has(m.jugador) || ![COMPRA, VENTA, TRASPASO].includes(m.tipo)) continue;
    const dueno = m.tipo === VENTA ? m.usuario1 : m.tipo === TRASPASO ? m.usuario2 : null;
    duenos.set(m.jugador, dueno ? usuarios[dueno] : undefined);
  }
  for (const j of jugadores) if (!duenos.has(j.id)) duenos.set(j.id, j.equipoId);
  return [...duenos].flatMap(([jugador, equipoId]) => {
    const en = equipoId === undefined ? undefined : altas.get(equipoId);
    const serie = v.valores[jugador];
    if (!equipoId || en === undefined || !serie) return [];
    const valor = euros(serie[diaDe(v, en)]);
    if (!valor) return [];
    return [{ jugador, equipoId, en, clausula: Math.max(CLAUSULA_MINIMA, Math.floor((valor * 5) / 3)), apertura: aperturaDe(serie, diaDe(v, en)) }];
  });
}

const esRedondo = (n: number) => n % 1000 === 0;
const SUBIDA_MINIMA = 1000;

/**
 * Qué cuentan las últimas cifras de una cláusula frente a la que había. Subir una cantidad
 * redonda las conserva: 13.993.631 → 15.993.631. Que una oferta las repita es casi
 * imposible (1 entre 1.000), salvo que la de antes ya fuera redonda: entonces no
 * demuestra nada. Una oferta tecleada, en cambio, suele ser una cifra redonda.
 */
type Huella = "conserva" | "redonda" | "otra" | "redondaDeRedonda" | "otraDeRedonda";

const diaMadrid = (en: number) => Date.parse(enMadrid.format(en)) / DIA_MS;

/**
 * Lo que costó subir hasta `clausula` la de un fichaje, sabiendo que está por encima de su
 * base y de lo que vale. Si las últimas cifras dicen el día, es exacto. Si no, va de haberla
 * subido el día en que más valía a haberlo hecho el que menos, en torno al desbloqueo.
 */
function subidaDe(f: Fichado, clausula: number, en: number, valor = 0): { min: number; max: number; huella: Huella } {
  const hasta = diaMadrid(en) - diaMadrid(f.en) - BLOQUEO_MS / DIA_MS + ANTES_DE_ABRIR;
  const dias = [...f.apertura.slice(0, Math.max(0, hasta + 1)), valor].filter((v) => v > 0 && v < clausula);
  const coste = (desde: number) => (clausula - Math.max(f.base, desde)) / 2;
  // Subirla lo mínimo sirve para que no baje con el valor: queda unos euros por encima.
  const vieneDe = (v: number) => clausula - v < SUBIDA_MINIMA || (!esRedondo(v) && esRedondo(clausula - v));
  const mismas = dias.find((v) => v > f.base && vieneDe(v));
  if (mismas) return { min: coste(mismas), max: coste(mismas), huella: "conserva" };
  if (vieneDe(f.base)) return { min: coste(0), max: coste(0), huella: "conserva" };
  const redondo = esRedondo(clausula);
  return {
    min: coste(Math.max(0, ...dias)),
    // Aún bloqueado, pudo subirse cualquier día desde que se fichó.
    max: coste(hasta >= ANTES_DE_ABRIR && dias.length ? Math.min(...dias) : 0),
    huella: esRedondo(f.base) && dias.every((v) => v <= f.base) ? (redondo ? "redondaDeRedonda" : "otraDeRedonda") : redondo ? "redonda" : "otra",
  };
}

type Huellas = { subidas: Map<Huella, number>; ofertas: Map<Huella, number> };

/** Cuánto más frecuente es esa huella en las subidas que se conocen que en las ofertas que se conocen. */
function indicioDe(huella: Huella, { subidas, ofertas }: Huellas): number {
  if (huella === "conserva") return 1;
  const de = (mapa: Map<Huella, number>, ...h: Huella[]) => h.reduce((n, x) => n + (mapa.get(x) ?? 0), 0);
  // Cada caso cuenta como si se hubiera visto una vez más: con pocos, casi no inclina.
  const redondas = de(ofertas, "redonda", "redondaDeRedonda") + 1;
  const total = redondas + de(ofertas, "otra", "otraDeRedonda") + 1;
  const oferta = (huella.startsWith("redonda") ? redondas : total - redondas) / total;
  const comunes: Huella[] = huella.endsWith("DeRedonda") ? ["redondaDeRedonda", "otraDeRedonda"] : ["conserva", "redonda", "otra"];
  const subida = (de(subidas, huella) + 1) / (de(subidas, ...comunes) + comunes.length);
  return subida / oferta;
}

/** Lo mismo con la hora: una oferta tiene una entre cien de caer justo en la primera hora. */
function indicioHora(alAbrir: boolean, pagos: { alAbrir: number; total: number }): number {
  const parte = (pagos.alAbrir + 1) / (pagos.total + 5);
  return alAbrir ? parte / 0.01 : (1 - parte) / 0.99;
}

/** Quien espera a que se abra una cláusula la paga enseguida; una oferta llega a cualquier hora. */
const RECIEN_ABIERTA_MS = 3_600_000;

type Plantilla = { id: string; equipoId: string; clausula: number | null; valor?: number | null };

export function detectarSubidas(antes: Plantilla[], ahora: Plantilla[], en: number, desde?: number): Subida[] {
  const previas = new Map(antes.map((j) => [`${j.equipoId}/${j.id}`, j.clausula]));
  return ahora.flatMap((j) => {
    const previa = previas.get(`${j.equipoId}/${j.id}`);
    if (!previa || !j.clausula) return [];
    // Si sube con el valor del jugador, no la ha pagado nadie.
    const sinPagar = Math.max(previa, j.valor ?? 0);
    return j.clausula > sinPagar ? [{ equipoId: j.equipoId, jugadorId: j.id, en, coste: (j.clausula - sinPagar) / 2, ...(desde && { desde }) }] : [];
  });
}

/** Quita las que se apuntaron por error cuando se creía que la cláusula no seguía al valor: todas a la hora en que cambia. */
export type Blindajes = { horas: number; /** Los puestos por cada equipo desde que se cerró la última jornada. */ usados: Record<string, number> };

/** null si el historial no llega a la última jornada cerrada. */
export function blindajesDe(p: { movimientos: Movimiento[]; completo: boolean; usuarios: Record<string, string>; esPremium?: boolean }): Blindajes | null {
  const premios = Math.max(...p.movimientos.filter((m) => m.tipo === PUNTOS).map((m) => m.en));
  if (premios === -Infinity && !p.completo) return null;
  const usados: Record<string, number> = {};
  for (const m of p.movimientos) {
    const equipo = m.tipo === BLINDAJE && m.en > premios - CIERRE_A_PREMIOS_MS && m.usuario1 ? p.usuarios[m.usuario1] : undefined;
    if (equipo) usados[equipo] = (usados[equipo] ?? 0) + 1;
  }
  const premium = premiumDesde(p.movimientos, p.esPremium ?? false) !== null;
  return { horas: BLINDAJE_MS[premium ? "premium" : "normal"] / 3_600_000, usados };
}

export type Rapidez = {
  /** Robos a jugadores que se sabe cuándo se abrieron. */
  robos: number;
  en5min: number;
  enHora: number;
  /** Horas que deja pasar la mitad de las veces. */
  mediana: number;
};

/** Cuánto tarda cada equipo en pagar una cláusula desde que se puede. null si falta historial. */
export function rapidezDe(p: {
  movimientos: Movimiento[]; completo: boolean; usuarios: Record<string, string>;
  esPremium?: boolean; iniciales?: Inicial[]; jornadas?: Jornada[];
}): Record<string, Rapidez> | null {
  if (!p.completo) return null;
  const premium = premiumDesde(p.movimientos, p.esPremium ?? false);
  const abre = new Map((p.iniciales ?? []).map((i) => [i.jugador, i.en + BLOQUEO_MS]));
  const inicios = (p.jornadas ?? []).map((j) => j.inicio).sort((a, b) => a - b);
  const tardan = new Map<string, number[]>();
  for (const m of [...p.movimientos].sort((a, b) => a.en - b.en)) {
    if (!m.jugador) continue;
    let desde = abre.get(m.jugador);
    if (m.tipo === BLINDAJE && desde !== undefined) {
      abre.set(m.jugador, Math.max(desde, m.en + BLINDAJE_MS[premium !== null && m.en >= premium ? "premium" : "normal"]));
    }
    if (m.tipo === TRASPASO && desde !== undefined) {
      // Con las cláusulas cerradas antes de una jornada, se abre al empezarla.
      for (const i of inicios) if (desde >= i - DIA_MS && desde < i) desde = i;
      const equipo = m.usuario1 && p.usuarios[m.usuario1];
      // Antes de abrirse solo puede ser una oferta aceptada.
      if (equipo && m.en >= desde - MINUTO_MS) tardan.set(equipo, [...(tardan.get(equipo) ?? []), Math.max(0, m.en - desde)]);
    }
    if (m.tipo === COMPRA || m.tipo === TRASPASO) abre.set(m.jugador, m.en + BLOQUEO_MS);
    else if (m.tipo === VENTA) abre.delete(m.jugador);
  }
  return Object.fromEntries(
    [...tardan].map(([equipo, ts]) => [equipo, {
      robos: ts.length,
      en5min: ts.filter((t) => t < 5 * MINUTO_MS).length,
      enHora: ts.filter((t) => t < 60 * MINUTO_MS).length,
      mediana: ts.sort((a, b) => a - b)[Math.floor(ts.length / 2)] / 3_600_000,
    }])
  );
}

export const soloPagadas = (subidas: Subida[]) =>
  subidas.filter((s) => enMadrid.format(s.en) === enMadrid.format(s.en - CAMBIO_DE_VALOR_MS));

/** Apunta en las salidas posteriores a `antes` la cláusula que tenía el jugador. */
export function ponerClausulas(
  movimientos: Movimiento[],
  antes: Plantilla[],
  leidaEn: number,
  usuarios: Record<string, string>
): Movimiento[] {
  const vistas = new Map(antes.map((j) => [`${j.equipoId}/${j.id}`, j]));
  return movimientos.map((m) => {
    if (m.clausulaVista || m.en <= leidaEn || ![VENTA, TRASPASO].includes(m.tipo)) return m;
    const dueno = m.tipo === VENTA ? m.usuario1 : m.usuario2;
    const j = dueno ? vistas.get(`${usuarios[dueno]}/${m.jugador}`) : null;
    return j?.clausula ? { ...m, clausulaVista: j.clausula, ...(j.valor && { valorVisto: j.valor }) } : m;
  });
}

type Entrada = {
  movimientos: Movimiento[];
  completo: boolean;
  /** Id de usuario (el que usa el tablón) → id de equipo. */
  usuarios: Record<string, string>;
  jugadores: Plantilla[];
  subidas: Subida[];
  propio: { equipoId: string; saldo: number } | null;
  /** Saldos reales conocidos, por equipo. */
  partidas?: Record<string, Partida>;
  jornadas?: Jornada[];
  recompensas?: Recompensa[];
  /** Si LaLiga dice que la liga es premium. */
  esPremium?: boolean;
  iniciales?: Inicial[];
  /** Desde cuándo se leen las cláusulas: las subidas posteriores se han visto todas. */
  vigilada?: number;
  ahora: number;
};

/** Las cuentas de cada equipo y lo que dejan sin saber. */
export function analizar(p: Entrada): { saldos: Saldos; evidencias: Evidencia[]; niveles: Nivel[]; abiertas: Abiertas } {
  const movs = [...p.movimientos].sort((a, b) => a.en - b.en);
  const inicio = movs[0]?.en ?? null;
  const base = {
    completo: p.completo && inicio !== null,
    movimientos: movs.length,
    desde: inicio === null ? null : new Date(inicio).toISOString(),
  };
  const clausulas = { pagadas: 0, acertadas: 0 };
  const abiertas: Abiertas = { total: 0, podian: 0, ofertas: 0 };
  if (!base.completo || inicio === null) return { saldos: { ...base, equipos: [], clausulas, control: null }, evidencias: [], niveles: [], abiertas };

  const cuentaNueva = (inicial: number, desde: number): Cuenta => ({
    inicial, neto: 0, desde, extraMax: 0, extraMin: 0, subidasSeguras: 0, subidasPosibles: 0,
    margen: 0, dudas: [], ocultas: [], minimos: [], pisos: [], activos: new Set(), topes: [],
    premios: 0, otrosPremios: 0, ventas: 0, compras: 0, vendidoAManagers: 0, compradoAManagers: 0,
  });
  const cuentas = new Map(Object.values(p.usuarios).map((id) => [id, cuentaNueva(INICIAL, inicio)]));
  // Al llegar a un saldo conocido, la cuenta empieza de nuevo desde él.
  const pendientes = new Map(Object.entries(p.partidas ?? {}).filter(([id]) => cuentas.has(id)));
  const aplicadas = new Map<string, Partida>();
  const aplicarPartidas = (hasta: number) => {
    for (const [id, partida] of pendientes) {
      if (partida.en >= hasta) continue;
      cuentas.set(id, cuentaNueva(partida.saldo, partida.en));
      aplicadas.set(id, partida);
      pendientes.delete(id);
    }
  };
  const premium = premiumDesde(movs, p.esPremium ?? false);
  const recompensas = p.recompensas ?? RECOMPENSAS;
  /** Lo más que se pudo cobrar viendo anuncios entre dos momentos, los dos días incluidos. */
  const cobrable = (desde: number, hasta: number, dias?: Set<string>) => {
    let total = 0;
    for (let en = desde; en <= hasta; en += DIA_MS) {
      if (dias && !dias.has(enMadrid.format(en))) continue;
      const r = recompensas.findLast((x) => x.en <= en) ?? recompensas[0];
      total += r.veces * (premium !== null && en >= premium ? r.premium : r.normal);
    }
    return total;
  };
  const minimoDe = (c: Cuenta) => c.inicial + c.neto + c.extraMin - c.subidasPosibles;
  const sinTopeDe = (c: Cuenta, en: number) =>
    c.inicial + c.neto + c.extraMax + diarias(c, en) - c.subidasSeguras;
  /** Si entonces estaba en negativo, hoy tiene como mucho lo que ha ganado después. */
  const maximoDe = (c: Cuenta, en: number) =>
    Math.min(sinTopeDe(c, en), ...c.topes.map((t) => c.neto - t.neto + t.extra - t.subidas + cobrable(t.en, en)));
  const subirMaximo = (c: Cuenta, falta: number) => {
    if (falta <= 0) return;
    c.extraMax += falta;
    for (const t of c.topes) t.extra += falta;
  };
  /** En ese momento había al menos `importe`: si la estimación no llega, se corrige. */
  const apuntarMinimo = (c: Cuenta, minimo: number, en: number, saldo = c.inicial + c.neto - c.subidasSeguras) => {
    const nuevo = { saldo, minimo, diarias: diarias(c, en), dudas: c.dudas.length, ocultas: c.ocultas.length };
    const previo = c.minimos.at(-1);
    // Entre dos dudas solo importa el momento más justo.
    if (previo?.dudas !== nuevo.dudas || previo.ocultas !== nuevo.ocultas) c.minimos.push(nuevo);
    else if (nuevo.saldo - nuevo.minimo < previo.saldo - previo.minimo) c.minimos[c.minimos.length - 1] = nuevo;
  };
  const alMenos = (c: Cuenta, importe: number, en: number, corregir = true) => {
    if (en >= (p.vigilada ?? Infinity)) return void c.pisos.push({ en, importe, neto: c.neto, corregir });
    apuntarMinimo(c, importe, en);
    if (!corregir) return;
    c.extraMin += Math.max(0, importe - minimoDe(c));
    subirMaximo(c, importe - maximoDe(c, en));
  };
  /** Lo que no se ha visto subir desde entonces ya estaba pagado: el mínimo de aquel día vale para hoy. */
  const aplicarPisos = (equipo: string, c: Cuenta) => {
    for (const { en, importe, neto, corregir } of c.pisos) {
      const despues = c.neto - neto - p.subidas.filter((s) => s.equipoId === equipo && s.en > en).reduce((n, s) => n + s.coste, 0);
      apuntarMinimo(c, importe, en, c.inicial + c.neto - c.subidasSeguras - despues);
      if (!corregir) continue;
      c.extraMin += Math.max(0, importe + despues - minimoDe(c));
      subirMaximo(c, importe + despues - maximoDe(c, p.ahora));
    }
  };
  const jornadas = [...(p.jornadas ?? [])].sort((a, b) => a.inicio - b.inicio);
  // El aviso sale con la jornada ya empezada.
  const enNegativo = jornadas.map((j, i) =>
    new Set(
      movs
        .filter((m) => m.tipo === SIN_PUNTUAR_POR_DEUDA && m.en >= j.inicio && m.en < (jornadas[i + 1]?.inicio ?? Infinity))
        .flatMap((m) => (m.usuario1 && p.usuarios[m.usuario1]) || [])
    )
  );
  let vistasJornadas = 0;
  const aplicarJornadas = (hasta: number) => {
    for (; vistasJornadas < jornadas.length && jornadas[vistasJornadas].inicio < hasta; vistasJornadas++) {
      const { inicio: en, puntuaron } = jornadas[vistasJornadas];
      aplicarPartidas(en);
      for (const id of puntuaron) {
        const c = cuentas.get(id);
        // Sin haber entrado aún en la liga, o con saldo conocido, no hay nada que corregir.
        if (c && !aplicadas.has(id) && en > c.desde && !enNegativo[vistasJornadas].has(id)) alMenos(c, 0, en);
      }
      for (const id of enNegativo[vistasJornadas]) {
        const c = cuentas.get(id);
        if (!c || aplicadas.has(id) || en <= c.desde) continue;
        c.topes.push({ en, saldo: c.inicial + c.neto - c.subidasSeguras, neto: c.neto, extra: 0, subidas: 0, dudas: c.dudas.length, ocultas: c.ocultas.length });
        // Si ni el mínimo llegaba a cero, faltaba algún gasto por contar.
        c.extraMin -= Math.max(0, minimoDe(c));
      }
    }
  };
  const clausulasCerradas = (en: number) => jornadas.some((j) => en >= j.inicio - CIERRE_MS && en < j.inicio);
  const fichados = new Map<string, Fichado>();
  /** Cuándo acaba el último blindaje de cada jugador: hasta entonces solo caben ofertas. */
  const blindados = new Map<string, number>();
  const equipoDe = (usuario: string | null) => (usuario ? (p.usuarios[usuario] ?? null) : null);
  type Concepto = "premios" | "otrosPremios" | "ventas" | "compras" | "vendidoAManagers" | "compradoAManagers";
  const sumar = (equipo: string | null, importe: number, concepto: Concepto) => {
    const c = equipo ? cuentas.get(equipo) : undefined;
    if (!c) return;
    c.neto += importe;
    c[concepto] += Math.abs(importe);
  };
  const diarias = (c: Cuenta, hasta: number) => cobrable(c.desde, hasta);
  const vistas = (equipo: string, jugador: string, desde: number, hasta: number) =>
    p.subidas
      .filter((s) => s.equipoId === equipo && s.jugadorId === jugador && s.en >= desde && s.en <= hasta)
      .reduce((n, s) => n + s.coste, 0);
  /** Lo que costó llegar a una cláusula que se conoce: lo visto, si se le vigila desde que se fichó. */
  const subidaHasta = (f: Fichado, clausula: number, en: number, valor: number) => {
    const visto = f.en >= (p.vigilada ?? Infinity) ? vistas(f.equipo, f.jugador, f.en, en) : 0;
    return visto > 0 ? { min: visto, max: visto, huella: "conserva" as const } : subidaDe(f, clausula, en, valor);
  };

  /**
   * Apunta lo gastado en subir la cláusula de un jugador mientras fue de `equipo`. Si no es
   * cierta que esa fuera su cláusula, devuelve lo que habría costado llegar a ella.
   */
  const cerrarEtapa = (equipo: string, jugador: string, hasta: number, clausula: number | null, valor: number, cierta = true) => {
    const c = cuentas.get(equipo);
    if (!c) return 0;
    const f = fichados.get(jugador);
    // De quien ya tenía al conocerse el saldo, solo cuenta lo que se le vea subir después.
    const conocido = aplicadas.get(equipo)?.en ?? 0;
    const suyo = f?.equipo === equipo && f.en > conocido ? f : null;
    const vista = vistas(equipo, jugador, Math.max(suyo?.en ?? 0, conocido), hasta);
    let segura = vista;
    let posible = vista;
    if (suyo && clausula && clausula > Math.max(suyo.base, valor)) {
      const coste = (cierta ? subidaHasta : subidaDe)(suyo, clausula, hasta, valor);
      posible = Math.max(vista, coste.max);
      if (cierta) segura = Math.max(vista, coste.min);
    }
    c.subidasSeguras += segura;
    c.subidasPosibles += posible;
    if (cierta) c.margen += posible - segura;
    // Bajo un tope solo cuenta lo que seguro que se subió después de él.
    for (const t of c.topes) t.subidas += suyo && suyo.en >= t.en ? segura : vistas(equipo, jugador, t.en, hasta);
    return cierta ? 0 : posible - segura;
  };
  const alAbrirse = (f: Fichado) => f.apertura[ANTES_DE_ABRIR] ?? 0;
  const ocultaDe = (f: Fichado, en: number) => ({
    equipoId: f.equipo, valor: alAbrirse(f), dias: (en - f.en - BLOQUEO_MS) / DIA_MS,
  });
  const niveles: Nivel[] = [];
  /** Cómo son las subidas y las ofertas que se conocen: con eso se juzgan las dudosas. */
  const huellas = { subidas: new Map<Huella, number>(), ofertas: new Map<Huella, number>() };
  const anotar = (mapa: Map<Huella, number>, h: Huella) => mapa.set(h, (mapa.get(h) ?? 0) + 1);
  const pagos = { alAbrir: 0, total: 0 };
  /** Última vez, antes de `en`, en que se pudo empezar a pagar su cláusula. */
  const abierta = (f: Fichado, en: number) => {
    const blindaje = blindados.get(f.jugador) ?? -Infinity;
    const libre = f.en + BLOQUEO_MS;
    return Math.max(libre, blindaje <= en ? blindaje : -Infinity, ...jornadas.flatMap((j) => (j.inicio <= en ? [j.inicio] : [])));
  };

  for (const i of p.iniciales ?? []) {
    fichados.set(i.jugador, { jugador: i.jugador, equipo: i.equipoId, en: i.en, base: i.clausula, apertura: i.apertura });
  }
  const fichar = (m: Movimiento, equipo: string) =>
    fichados.set(m.jugador!, { jugador: m.jugador!, equipo, en: m.en, base: Math.max(m.importe, CLAUSULA_MINIMA), apertura: m.apertura ?? [] });

  // En negativo no se puede subir una cláusula: quien lo hizo tenía el dinero.
  const porMirar = [...p.subidas].sort((a, b) => a.en - b.en);
  const aplicarSubidas = (hasta: number) => {
    while (porMirar.length > 0 && porMirar[0].en < hasta) {
      const { equipoId, en, desde = en - HORA_MS } = porMirar.shift()!;
      const c = cuentas.get(equipoId);
      // Si movió dinero entre las dos lecturas, no se sabe cuánto tenía al subirla.
      const movio = movs.some((m) => m.en >= desde && m.en <= en && [m.usuario1, m.usuario2].some((u) => equipoDe(u) === equipoId));
      if (c && !aplicadas.has(equipoId) && !movio) alMenos(c, 0, en);
    }
  };

  for (const m of movs) {
    aplicarSubidas(m.en);
    aplicarJornadas(m.en);
    aplicarPartidas(m.en);
    const uno = equipoDe(m.usuario1);
    const dos = equipoDe(m.usuario2);
    if ([COMPRA, VENTA, TRASPASO].includes(m.tipo)) cuentas.get(uno ?? "")?.activos.add(enMadrid.format(m.en));
    if (m.tipo === PUNTOS) sumar(uno, m.importe, "premios");
    else if (OTROS_INGRESOS.includes(m.tipo)) sumar(uno, m.importe, "otrosPremios");
    else if (m.tipo === ALTA) {
      const c = uno ? cuentas.get(uno) : undefined;
      if (c) c.desde = m.en;
    } else if (m.tipo === BLINDAJE) {
      if (m.jugador) blindados.set(m.jugador, m.en + BLINDAJE_MS[premium !== null && m.en >= premium ? "premium" : "normal"]);
    } else if (m.tipo === CESION) {
      sumar(uno, m.importe, "ventas");
      sumar(dos, -m.importe, "compras");
    } else if (m.tipo === VENTA) {
      if (uno && m.jugador) {
        const f = fichados.get(m.jugador);
        cerrarEtapa(uno, m.jugador, m.en, m.clausulaVista ?? null, m.valorVisto ?? 0);
        if (f?.equipo === uno && alAbrirse(f) && m.en - f.en >= BLOQUEO_MS) {
          const vendido = ocultaDe(f, m.en);
          if (!m.clausulaVista) cuentas.get(uno)?.ocultas.push(vendido);
          else {
            const subida = m.clausulaVista > Math.max(f.base, m.valorVisto ?? 0) ? subidaHasta(f, m.clausulaVista, m.en, m.valorVisto ?? 0) : null;
            niveles.push({ ...vendido, coste: subida ? (subida.min + subida.max) / 2 : 0, vendido: true });
          }
        }
      }
      sumar(uno, m.importe, "ventas");
      if (m.jugador) fichados.delete(m.jugador);
    } else if (m.tipo === COMPRA) {
      sumar(uno, -m.importe, "compras");
      const c = uno && !aplicadas.has(uno) ? cuentas.get(uno) : undefined;
      if (c && m.plantilla) alMenos(c, -DEUDA_MAXIMA * HOLGURA_DEUDA * m.plantilla, m.en, false);
      if (uno && m.jugador) fichar(m, uno);
    } else if (m.tipo === TRASPASO) {
      // Sin haber visto la cláusula, solo pudo pagarse si pasó el bloqueo y no costó
      // menos de lo que tenía sin subirla. Aun así pudo ser una oferta aceptada.
      const previo = m.jugador ? fichados.get(m.jugador) : undefined;
      const conocido = previo?.equipo === dos ? previo : undefined;
      const protegido = !!conocido &&
        (m.en - conocido.en < BLOQUEO_MS || clausulasCerradas(m.en) || m.en < (blindados.get(m.jugador!) ?? -Infinity));
      const sinSubir = conocido && [0, 1].map((i) => Math.max(conocido.base, m.valor?.[i] ?? 0));
      const igual = !!sinSubir && !protegido && sinSubir.includes(m.importe);
      const vista = m.clausulaVista !== undefined;
      const pudoSer = igual || (vista ? m.importe === m.clausulaVista : !!sinSubir && !protegido && m.importe > sinSubir[0]);
      const subida = sinSubir && m.importe > sinSubir[1] ? subidaDe(conocido, m.importe, m.en, m.valor?.[1]) : null;
      const segura = pudoSer && (igual || vista || subida?.huella === "conserva");
      const alAbrir = !!conocido && pudoSer && m.en - abierta(conocido, m.en) < RECIEN_ABIERTA_MS;
      if (sinSubir && !protegido) {
        abiertas.total++;
        // Con la cláusula por encima del valor, se podía haber ofrecido menos.
        if (sinSubir[0] > (m.valor?.[1] ?? Infinity)) abiertas.podian++;
        if (!pudoSer) abiertas.ofertas++;
      }
      if (segura) {
        pagos.total++;
        if (alAbrir) pagos.alAbrir++;
      } else if (subida && !pudoSer) anotar(huellas.ofertas, subida.huella);
      const c = uno ? cuentas.get(uno) : undefined;
      if (pudoSer && c) {
        // Una cláusula no se puede pagar a crédito: el dinero estaba ahí.
        const maximo = maximoDe(c, m.en);
        // Con un saldo conocido no hay dinero inicial que descubrir: si no cabe, es un fallo.
        const corregir = !aplicadas.has(uno!);
        if (corregir && segura) alMenos(c, m.importe, m.en);
        else if (corregir) subirMaximo(c, m.importe - maximo);
        if (segura) {
          clausulas.pagadas++;
          if (m.importe <= maximo) clausulas.acertadas++;
        }
      }
      if (dos && m.jugador) {
        // Lo que se gastó en los que se llevaron por la cláusula enseña lo que se gasta en los demás.
        if (conocido && pudoSer && alAbrirse(conocido)) {
          niveles.push({ ...ocultaDe(conocido, m.en), coste: subida ? (subida.min + subida.max) / 2 : 0, ...(!segura && { dudoso: true }) });
        }
        if (subida && segura) anotar(huellas.subidas, subida.huella);
        const coste = cerrarEtapa(dos, m.jugador, m.en, pudoSer ? m.importe : (m.clausulaVista ?? null), m.valor?.[1] ?? 0, vista || segura);
        if (coste > 0) cuentas.get(dos)?.dudas.push({ coste, huella: subida?.huella ?? "otra", alAbrir });
        // Aceptar una oferta también es entrar a jugar; que te roben, no.
        if (conocido && !pudoSer) cuentas.get(dos)?.activos.add(enMadrid.format(m.en));
      }
      sumar(uno, -m.importe, "compradoAManagers");
      sumar(dos, m.importe, "vendidoAManagers");
      if (uno && m.jugador) fichar(m, uno);
      else if (m.jugador) fichados.delete(m.jugador);
    }
  }
  aplicarSubidas(Infinity);
  aplicarJornadas(p.ahora);
  aplicarPartidas(Infinity);
  for (const j of p.jugadores) cerrarEtapa(j.equipoId, j.id, p.ahora, j.clausula, j.valor ?? 0);
  for (const [id, c] of cuentas) aplicarPisos(id, c);

  const gestion = new Map([...cuentas.keys()].map((id) => [id, { desbloqueados: 0, subidos: 0, pagado: 0, valor: 0 }]));
  for (const j of p.jugadores) {
    const f = fichados.get(j.id);
    const g = gestion.get(j.equipoId);
    if (!g || !j.clausula || f?.equipo !== j.equipoId) continue;
    const subida = j.clausula > Math.max(f.base, j.valor ?? 0);
    const coste = subida ? subidaHasta(f, j.clausula, p.ahora, j.valor ?? 0) : null;
    if (coste) anotar(huellas.subidas, coste.huella);
    if (p.ahora - f.en < BLOQUEO_MS) continue;
    if (alAbrirse(f)) niveles.push({ ...ocultaDe(f, p.ahora), coste: coste ? (coste.min + coste.max) / 2 : 0 });
    g.desbloqueados++;
    if (subida) g.subidos++;
  }
  for (const m of movs) {
    const g = m.tipo === COMPRA && m.valor ? gestion.get(equipoDe(m.usuario1) ?? "") : undefined;
    if (!g) continue;
    g.pagado += m.importe;
    g.valor += (m.valor![0] + m.valor![1]) / 2;
  }
  const habitosDe = (id: string): Habitos => {
    const { desbloqueados, subidos, pagado, valor } = gestion.get(id)!;
    return { desbloqueados, subidos, sobreprecio: valor ? pagado / valor - 1 : null };
  };

  const equipos = [...cuentas].map(([equipoId, c]) => ({
    equipoId,
    min: Math.round(Math.min(minimoDe(c), maximoDe(c, p.ahora))),
    max: Math.round(maximoDe(c, p.ahora)),
    ...(c.topes.length > 0 && { sinTope: Math.round(sinTopeDe(c, p.ahora)), negativas: c.topes.length }),
    partida: aplicadas.get(equipoId) ?? null,
    habitos: habitosDe(equipoId),
    desglose: {
      premios: c.premios,
      otrosPremios: c.otrosPremios,
      ventas: c.ventas,
      compras: c.compras,
      vendidoAManagers: c.vendidoAManagers,
      compradoAManagers: c.compradoAManagers,
      subidas: [Math.round(c.subidasSeguras), Math.round(c.subidasPosibles)] as [number, number],
      diarias: diarias(c, p.ahora),
    },
  }));
  const mio = equipos.find((e) => e.equipoId === p.propio?.equipoId);
  const evidencias = [...cuentas].map(([equipoId, c]): Evidencia => ({
    equipoId,
    saldo: c.inicial + c.neto - c.subidasSeguras,
    margen: c.margen,
    diarias: diarias(c, p.ahora),
    activas: cobrable(c.desde, p.ahora, c.activos),
    dudas: c.dudas.map((d) => ({
      coste: d.coste,
      indicio: indicioDe(d.huella, huellas) * indicioHora(d.alAbrir, pagos),
    })),
    ocultas: c.ocultas,
    minimos: c.minimos,
    topes: c.topes.map((t) => ({
      saldo: t.saldo, despues: c.neto - t.neto - t.subidas, diarias: diarias(c, t.en), diariasDespues: cobrable(t.en, p.ahora), dudas: t.dudas, ocultas: t.ocultas,
    })),
  }));
  const contados = [PUNTOS, ...OTROS_INGRESOS, TRASPASO, CESION, COMPRA, VENTA];
  const saldos: Saldos = {
    ...base,
    sinContar: [...new Set(movs.filter((m) => m.importe && !contados.includes(m.tipo)).map((m) => m.tipo))],
    equipos: equipos.filter((e) => e !== mio),
    clausulas,
    premium,
    control: mio && p.propio ? { real: p.propio.saldo, min: mio.min, max: mio.max, sinTope: mio.sinTope, negativas: mio.negativas, desglose: mio.desglose, partida: mio.partida, habitos: mio.habitos } : null,
  };
  return { saldos, evidencias, niveles, abiertas };
}

export const estimarSaldos = (p: Entrada): Saldos => analizar(p).saldos;
