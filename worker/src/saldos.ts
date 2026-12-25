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
 * Para que el rango no sea enorme hace falta el valor del día de cada fichaje (`valor`).
 *
 * Otras reglas estrechan el rango: quien puntuó en una jornada no estaba en negativo al
 * empezarla, quien no puntuó «debido a saldo negativo» sí lo estaba (lo publica el tablón), y en las 24 horas anteriores no se pueden pagar cláusulas.
 *
 * Reglas medidas por PlatanosVerdes/laliga-fantasy (docs/clauses.md): al fichar, la
 * cláusula es el mayor de precio y valor, con un mínimo de 1 M; después solo cambia
 * si el dueño paga.
 */

import type { Evidencia, Nivel, Probable } from "./estimacion";

const INICIAL = 100_000_000;
const CLAUSULA_MINIMA = 1_000_000;
const DIA_MS = 86_400_000;
/** Las cláusulas se cierran este tiempo antes de cada jornada. */
const CIERRE_MS = DIA_MS;
const BLOQUEO_MS = 14 * DIA_MS;
const BLINDAJE_MS = DIA_MS;
/** Para pujar se puede deber hasta esta parte de lo que vale la plantilla. */
export const DEUDA_MAXIMA = 0.2;
/** Holgura por lo que cambia el valor entre la puja y el fichaje. */
const HOLGURA_DEUDA = 1.05;
/** Entre pujar y fichar cambia el valor: hasta aquí no se da por segura una subida. */
const MARGEN_VALOR = 1.05;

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
  /** Menor y mayor valor que pudo tener el jugador al ficharlo: con valores exactos, el mismo. */
  valor?: [number, number];
  /** `valor` está al euro, no redondeado a miles. */
  exacto?: boolean;
  /** Mayor valor en torno al día en que se le acabó el bloqueo tras este fichaje. */
  valorLibre?: number;
  /** Menor valor en los días en que se pudo hacer la oferta: caducan a los 3 días. */
  valorOferta?: number;
  /** En una salida, la última cláusula vista antes: solo si ya se vigilaba la liga. */
  clausulaVista?: number;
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
export type Subida = { equipoId: string; jugadorId: string; en: number; coste: number };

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
  /** De los que tiene, ya sin bloqueo y que al acabarlo valían más que su cláusula inicial. */
  conMotivo: number;
  /** Cuántos de esos tienen la cláusula subida. */
  subidos: number;
  /** Parte de las ventas dudosas que se cuentan como subida: lo suyo, acercado a la media de la liga. */
  frecuencia: number | null;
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

type Fichado = Pick<Movimiento, "valor" | "exacto" | "valorLibre"> & { jugador: string; equipo: string; en: number; precio: number; deLaLiga: boolean; /** Inicial sin confirmar con qué cláusula empezó: se supone que con su valor. */ supuesta?: boolean };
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
  dudas: { coste: number; huella: Huella; alAbrir: boolean; barata: boolean }[];
  ocultas: Evidencia["ocultas"];
  minimos: Evidencia["minimos"];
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

/** Con pocos jugadores a la vista, pesa más la media de la liga: como si hubiera estos de más. */
const PESO_LIGA = 4;

/** Saldo si esa parte de las ventas dudosas fueron subidas y se cobró esa parte de las recompensas. */
export const saldoConFrecuencia = (
  e: { min: number; max: number; sinTope?: number; desglose: Pick<Desglose, "subidas" | "diarias"> },
  frecuencia: number,
  cobro: number
) => {
  const [seguras, posibles] = e.desglose.subidas;
  const saldo = (e.sinTope ?? e.max) - e.desglose.diarias * (1 - cobro) - frecuencia * (posibles - seguras);
  return Math.round(Math.max(e.min, Math.min(e.max, saldo)));
};

/** El valor cambia de madrugada, sobre las 00:30: hasta la 1 no se sabe cuál de los dos valía. */
const CAMBIO_DE_VALOR_MS = 3_600_000;

/** Añade el valor de aquel día a los fichajes que aún no lo tienen, o que lo tienen redondeado. */
export function ponerValores(movimientos: Movimiento[], v: ValoresDiarios): Movimiento[] {
  const euros = (miles: number) => Math.round(miles * 1000);
  return movimientos.map((m) => {
    const alDia = m.valor && (m.exacto || !v.exacto);
    if ((alDia && m.valorLibre && (m.valorOferta || m.tipo !== TRASPASO)) || !m.jugador || ![COMPRA, TRASPASO].includes(m.tipo)) return m;
    const n = diaDe(v, m.en);
    const serie = v.valores[m.jugador];
    if (!serie) return m;
    const entre = (a: number, b: number) => serie.slice(Math.max(0, a), b + 1).flatMap((x) => (x ? [euros(x)] : []));
    // Con valores redondeados a miles tampoco se afina el día.
    const delDia = v.exacto ? entre(diaDe(v, m.en - CAMBIO_DE_VALOR_MS), n) : entre(n - 1, n + 1);
    const libre = n + BLOQUEO_MS / DIA_MS;
    return {
      ...m,
      ...(!alDia && serie[n] && { valor: [Math.min(...delDia), Math.max(...delDia)] as [number, number], ...(v.exacto && { exacto: true }) }),
      ...(m.tipo === TRASPASO && serie[n] && { valorOferta: Math.min(...entre(n - 4, n + 1)) }),
      ...(serie[libre] && { valorLibre: Math.max(...entre(libre - 1, libre + 1)) }),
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

/** Un jugador de la plantilla con la que empezó un equipo y lo que valía la víspera, ese día y el siguiente. */
export type Inicial = { jugador: string; equipoId: string; en: number; valores: [number, number, number]; valorLibre?: number };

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
    const dia = diaDe(v, en);
    const de = (n: number) => Math.round((serie[n] ?? 0) * 1000);
    const valores: [number, number, number] = [de(dia - 1), de(dia), de(dia + 1)];
    return valores.every(Boolean) ? [{ jugador, equipoId, en, valores, valorLibre: de(dia + BLOQUEO_MS / DIA_MS) || undefined }] : [];
  });
}

/** Con menos coincidencias podría ser casualidad: cada una tiene una probabilidad de 1 entre 1.000. */
const COINCIDENCIAS = 3;

/**
 * Nadie ha publicado con qué cláusula empieza la plantilla inicial. Si fuera el valor de ese
 * día, las cláusulas de los que no se han movido y lo pagado por los demás conservarían sus
 * últimas cifras. Devuelve con cuál de los tres días cuadra, o null si no se confirma.
 */
export function diaDeLasIniciales(iniciales: Inicial[], importes: Map<string, number>): 0 | 1 | 2 | null {
  const cuentas = ([0, 1, 2] as const).map((k) =>
    iniciales.filter((i) => {
      const c = Math.max(CLAUSULA_MINIMA, i.valores[k]);
      const importe = importes.get(i.jugador);
      return importe !== undefined && !esRedondo(c) && importe >= c && esRedondo(importe - c);
    }).length
  );
  const mejor = Math.max(...cuentas);
  return mejor >= COINCIDENCIAS ? (cuentas.indexOf(mejor) as 0 | 1 | 2) : null;
}

/** Con qué cláusula empezó: lo mayor de precio y valor de ese día. Un rango si el valor no se sabe bien. */
function clausulaInicial(f: Pick<Fichado, "precio" | "valor">): [number, number] {
  const pagado = Math.max(f.precio, CLAUSULA_MINIMA);
  return [Math.max(pagado, f.valor?.[0] ?? 0), Math.max(pagado, f.valor?.[1] ?? 0)];
}

const esRedondo = (n: number) => n % 1000 === 0;

/**
 * Qué cuentan las últimas cifras de un importe frente a la cláusula inicial. Subir una
 * cantidad redonda las conserva: 13.993.631 → 15.993.631. Que una oferta las repita es
 * casi imposible (1 entre 1.000), salvo que la inicial ya fuera redonda: entonces no
 * demuestra nada. Una oferta tecleada, en cambio, suele ser una cifra redonda.
 */
type Huella = "conserva" | "redonda" | "otra" | "redondaDeRedonda" | "otraDeRedonda" | null;

function huellaDe(f: Pick<Fichado, "precio" | "valor">, importe: number): Huella {
  const [inicial, otra] = clausulaInicial(f);
  if (esRedondo(inicial) && inicial === otra) return esRedondo(importe) ? "redondaDeRedonda" : "otraDeRedonda";
  if ([inicial, otra].some((c) => !esRedondo(c) && importe >= c && esRedondo(importe - c))) return "conserva";
  return inicial === otra ? (esRedondo(importe) ? "redonda" : "otra") : null;
}

/** Nadie acepta una oferta por menos de lo que vale el jugador: LaLiga da casi eso. */
function pagadoPorDebajo(m: Movimiento): boolean {
  return !!m.valor && m.importe < m.valor[0] * 0.97;
}

/** LaLiga no deja ofrecer menos del valor: si se pagó menos, fue la cláusula. */
function imposibleComoOferta(m: Movimiento): boolean {
  // El margen es por el redondeo de los valores guardados.
  return !!m.valorOferta && m.importe < m.valorOferta - 1000;
}

/** Un precio por debajo del valor hace diez veces más creíble que fuera la cláusula. */
const INDICIO_BARATA = 10;

type Huellas = { subidas: Map<Huella, number>; ofertas: Map<Huella, number> };

/** Cuánto más frecuente es esa huella en las subidas que se conocen que en las ofertas que se conocen. */
function indicioDe(huella: Huella, { subidas, ofertas }: Huellas): number {
  if (huella === null || huella === "conserva") return 1;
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

type Plantilla = { id: string; equipoId: string; clausula: number | null };

export function detectarSubidas(antes: Plantilla[], ahora: Plantilla[], en: number): Subida[] {
  const previas = new Map(antes.map((j) => [`${j.equipoId}/${j.id}`, j.clausula]));
  return ahora.flatMap((j) => {
    const previa = previas.get(`${j.equipoId}/${j.id}`);
    if (!previa || !j.clausula || j.clausula <= previa) return [];
    return [{ equipoId: j.equipoId, jugadorId: j.id, en, coste: (j.clausula - previa) / 2 }];
  });
}

/** Apunta en las salidas posteriores a `antes` la cláusula que tenía el jugador. */
export function ponerClausulas(
  movimientos: Movimiento[],
  antes: Plantilla[],
  leidaEn: number,
  usuarios: Record<string, string>
): Movimiento[] {
  const vistas = new Map(antes.map((j) => [`${j.equipoId}/${j.id}`, j.clausula]));
  return movimientos.map((m) => {
    if (m.clausulaVista || m.en <= leidaEn || ![VENTA, TRASPASO].includes(m.tipo)) return m;
    const dueno = m.tipo === VENTA ? m.usuario1 : m.usuario2;
    const clausula = dueno ? vistas.get(`${usuarios[dueno]}/${m.jugador}`) : null;
    return clausula ? { ...m, clausulaVista: clausula } : m;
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
  ahora: number;
};

/** Las cuentas de cada equipo y lo que dejan sin saber. */
export function analizar(p: Entrada): { saldos: Saldos; evidencias: Evidencia[]; niveles: Nivel[] } {
  const movs = [...p.movimientos].sort((a, b) => a.en - b.en);
  const inicio = movs[0]?.en ?? null;
  const base = {
    completo: p.completo && inicio !== null,
    movimientos: movs.length,
    desde: inicio === null ? null : new Date(inicio).toISOString(),
  };
  const clausulas = { pagadas: 0, acertadas: 0 };
  if (!base.completo || inicio === null) return { saldos: { ...base, equipos: [], clausulas, control: null }, evidencias: [], niveles: [] };

  const cuentaNueva = (inicial: number, desde: number): Cuenta => ({
    inicial, neto: 0, desde, extraMax: 0, extraMin: 0, subidasSeguras: 0, subidasPosibles: 0,
    margen: 0, dudas: [], ocultas: [], minimos: [], activos: new Set(), topes: [],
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
  const apuntarMinimo = (c: Cuenta, minimo: number, en: number) => {
    const nuevo = { saldo: c.inicial + c.neto - c.subidasSeguras, minimo, diarias: diarias(c, en), dudas: c.dudas.length, ocultas: c.ocultas.length };
    const previo = c.minimos.at(-1);
    // Entre dos dudas solo importa el momento más justo.
    if (previo?.dudas !== nuevo.dudas || previo.ocultas !== nuevo.ocultas) c.minimos.push(nuevo);
    else if (nuevo.saldo - nuevo.minimo < previo.saldo - previo.minimo) c.minimos[c.minimos.length - 1] = nuevo;
  };
  const alMenos = (c: Cuenta, importe: number, en: number) => {
    apuntarMinimo(c, importe, en);
    c.extraMin += Math.max(0, importe - minimoDe(c));
    subirMaximo(c, importe - maximoDe(c, en));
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
  /** Último blindaje de cada jugador: en esas 24 horas solo caben ofertas. */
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

  /**
   * Apunta lo gastado en subir la cláusula de un jugador mientras fue de `equipo`. Si no es
   * cierta que esa fuera su cláusula, devuelve lo que habría costado llegar a ella.
   */
  const cerrarEtapa = (equipo: string, jugador: string, hasta: number, clausula: number | null, cierta = true) => {
    const c = cuentas.get(equipo);
    if (!c) return 0;
    const f = fichados.get(jugador);
    // De quien ya tenía al conocerse el saldo, solo cuenta lo que se le vea subir después.
    const conocido = aplicadas.get(equipo)?.en ?? 0;
    const suyo = f?.equipo === equipo && f.en > conocido ? f : null;
    const vista = vistas(equipo, jugador, Math.max(suyo?.en ?? 0, conocido), hasta);
    let segura = vista;
    let posible = vista;
    // De la plantilla inicial no se sabe con qué cláusula empezó.
    if (suyo && clausula) {
      const [minima, maxima] = clausulaInicial(suyo);
      posible = Math.max(vista, (clausula - minima) / 2);
      if (!cierta) segura = vista;
      else if (suyo.valor) segura = Math.max(vista, (clausula - maxima) / 2);
      // Sin saber el valor: a LaLiga no se le compra por debajo; por cláusula sí puede pasar.
      else if (suyo.deLaLiga) segura = Math.max(vista, (clausula - minima * MARGEN_VALOR) / 2);
    }
    c.subidasSeguras += segura;
    c.subidasPosibles += posible;
    if (cierta) c.margen += posible - segura;
    // Bajo un tope solo cuenta lo que seguro que se subió después de él.
    for (const t of c.topes) t.subidas += suyo && suyo.en >= t.en ? segura : vistas(equipo, jugador, t.en, hasta);
    return cierta ? 0 : posible - segura;
  };
  const niveles: Nivel[] = [];
  /** Cómo son las subidas y las ofertas que se conocen: con eso se juzgan las dudosas. */
  const huellas = { subidas: new Map<Huella, number>(), ofertas: new Map<Huella, number>() };
  const anotar = (mapa: Map<Huella, number>, h: Huella) => mapa.set(h, (mapa.get(h) ?? 0) + 1);
  const pagos = { alAbrir: 0, total: 0 };
  /** Última vez, antes de `en`, en que se pudo empezar a pagar su cláusula. */
  const abierta = (f: Fichado, en: number) => {
    const blindaje = (blindados.get(f.jugador) ?? -Infinity) + BLINDAJE_MS;
    const libre = f.en + BLOQUEO_MS;
    return Math.max(libre, blindaje <= en ? blindaje : -Infinity, ...jornadas.flatMap((j) => (j.inicio <= en ? [j.inicio] : [])));
  };

  // La primera cifra que se conoce de cada inicial: lo que se pagó por él o la cláusula que tiene.
  const primeras = new Map<string, number>();
  const vistos = new Set<string>();
  for (const m of movs) {
    if (!m.jugador || vistos.has(m.jugador) || ![COMPRA, VENTA, TRASPASO].includes(m.tipo)) continue;
    vistos.add(m.jugador);
    if (m.tipo === TRASPASO) primeras.set(m.jugador, m.importe);
  }
  for (const j of p.jugadores) if (!vistos.has(j.id) && j.clausula) primeras.set(j.id, j.clausula);
  const cual = diaDeLasIniciales(p.iniciales ?? [], primeras);
  for (const i of p.iniciales ?? []) {
    const valor = i.valores[cual ?? 1];
    fichados.set(i.jugador, { supuesta: cual === null, jugador: i.jugador, equipo: i.equipoId, en: i.en, precio: 0, deLaLiga: true, valor: [valor, valor], exacto: true, valorLibre: i.valorLibre });
  }

  for (const m of movs) {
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
      if (m.jugador) blindados.set(m.jugador, m.en);
    } else if (m.tipo === CESION) {
      sumar(uno, m.importe, "ventas");
      sumar(dos, -m.importe, "compras");
    } else if (m.tipo === VENTA) {
      if (uno && m.jugador) {
        const f = fichados.get(m.jugador);
        cerrarEtapa(uno, m.jugador, m.en, f?.supuesta ? null : (m.clausulaVista ?? null));
        if (f?.equipo === uno && !m.clausulaVista && f.valorLibre && m.en - f.en >= BLOQUEO_MS) {
          const inicial = clausulaInicial(f)[1];
          cuentas.get(uno)?.ocultas.push({ motivo: f.valorLibre > inicial, inicial, valor: f.valorLibre });
        }
      }
      sumar(uno, m.importe, "ventas");
      if (m.jugador) fichados.delete(m.jugador);
    } else if (m.tipo === COMPRA) {
      sumar(uno, -m.importe, "compras");
      const c = uno && !aplicadas.has(uno) ? cuentas.get(uno) : undefined;
      if (c && m.plantilla) apuntarMinimo(c, -DEUDA_MAXIMA * HOLGURA_DEUDA * m.plantilla, m.en);
      if (uno && m.jugador) fichados.set(m.jugador, { jugador: m.jugador, equipo: uno, en: m.en, precio: m.importe, deLaLiga: true, valor: m.valor, exacto: m.exacto, valorLibre: m.valorLibre });
    } else if (m.tipo === TRASPASO) {
      // Sin haber visto la cláusula, solo pudo pagarse si pasó el bloqueo y no costó
      // menos que la inicial. Aun así pudo ser una oferta aceptada.
      const previo = m.jugador ? fichados.get(m.jugador) : undefined;
      const vista = m.clausulaVista !== undefined;
      const conocido = previo?.equipo === dos ? previo : undefined;
      const protegido = !!conocido &&
        (m.en - conocido.en < BLOQUEO_MS || clausulasCerradas(m.en) || m.en - (blindados.get(m.jugador!) ?? -Infinity) < BLINDAJE_MS);
      const pudoSer = vista ? m.importe === m.clausulaVista :
        !!conocido && !protegido && m.importe >= clausulaInicial(conocido)[0];
      const huella = conocido ? huellaDe(conocido, m.importe) : null;
      const segura = pudoSer && (!conocido?.supuesta || huella === "conserva") && (vista || huella === "conserva" || m.importe === clausulaInicial(conocido!)[0] || imposibleComoOferta(m));
      const alAbrir = !!conocido && pudoSer && m.en - abierta(conocido, m.en) < RECIEN_ABIERTA_MS;
      if (segura) {
        pagos.total++;
        if (alAbrir) pagos.alAbrir++;
      } else if (conocido && (protegido || vista)) anotar(huellas.ofertas, huella);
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
        // Lo que se subió a quien ya se podían llevar enseña cuánto se sube a los demás.
        // Los que seguro que se llevaron por la cláusula no: se los llevan porque era barata.
        if (conocido?.valorLibre && !segura && (pudoSer || vista) && m.en - conocido.en >= BLOQUEO_MS) {
          const inicial = clausulaInicial(conocido)[1];
          niveles.push({ motivo: conocido.valorLibre > inicial, subida: Math.max(0, (m.clausulaVista ?? m.importe) - inicial) / conocido.valorLibre });
        }
        const coste = cerrarEtapa(dos, m.jugador, m.en, m.clausulaVista ?? (pudoSer ? m.importe : null), vista || segura);
        if (coste > 0) cuentas.get(dos)?.dudas.push({ coste, huella, alAbrir, barata: pagadoPorDebajo(m) });
        // Aceptar una oferta también es entrar a jugar; que te roben, no.
        if (conocido && !pudoSer) cuentas.get(dos)?.activos.add(enMadrid.format(m.en));
      }
      sumar(uno, -m.importe, "compradoAManagers");
      sumar(dos, m.importe, "vendidoAManagers");
      if (uno && m.jugador) fichados.set(m.jugador, { jugador: m.jugador, equipo: uno, en: m.en, precio: m.importe, deLaLiga: false, valor: m.valor, exacto: m.exacto, valorLibre: m.valorLibre });
      else if (m.jugador) fichados.delete(m.jugador);
    }
  }
  aplicarJornadas(p.ahora);
  aplicarPartidas(Infinity);
  for (const j of p.jugadores) {
    const f = fichados.get(j.id);
    const fiable = !f?.supuesta || (j.clausula !== null && huellaDe(f, j.clausula) === "conserva");
    cerrarEtapa(j.equipoId, j.id, p.ahora, fiable ? j.clausula : null);
  }

  const gestion = new Map([...cuentas.keys()].map((id) => [id, { conMotivo: 0, subidos: 0, pagado: 0, valor: 0 }]));
  for (const j of p.jugadores) {
    const f = fichados.get(j.id);
    const g = gestion.get(j.equipoId);
    if (!g || !j.clausula || f?.equipo !== j.equipoId || !f.valor) continue;
    const inicial = clausulaInicial(f)[1];
    if (j.clausula > inicial) anotar(huellas.subidas, huellaDe(f, j.clausula));
    if (p.ahora - f.en < BLOQUEO_MS || !f.valorLibre) continue;
    niveles.push({ motivo: f.valorLibre > inicial, subida: Math.max(0, j.clausula - inicial) / f.valorLibre });
    // Si valía menos que la cláusula no corría peligro, y no subirla no dice nada.
    if (f.valorLibre <= inicial) continue;
    g.conMotivo++;
    if (j.clausula > inicial) g.subidos++;
  }
  for (const m of movs) {
    const g = m.tipo === COMPRA && m.valor ? gestion.get(equipoDe(m.usuario1) ?? "") : undefined;
    if (!g) continue;
    g.pagado += m.importe;
    g.valor += (m.valor![0] + m.valor![1]) / 2;
  }
  const liga = [...gestion.values()].reduce((n, g) => [n[0] + g.subidos, n[1] + g.conMotivo], [0, 0]);
  const habitosDe = (id: string): Habitos => {
    const { conMotivo, subidos, pagado, valor } = gestion.get(id)!;
    return {
      conMotivo,
      subidos,
      frecuencia: liga[1] ? (subidos + (PESO_LIGA * liga[0]) / liga[1]) / (conMotivo + PESO_LIGA) : null,
      sobreprecio: valor ? pagado / valor - 1 : null,
    };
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
      indicio: indicioDe(d.huella, huellas) * indicioHora(d.alAbrir, pagos) * (d.barata ? INDICIO_BARATA : 1),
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
  return { saldos, evidencias, niveles };
}

export const estimarSaldos = (p: Entrada): Saldos => analizar(p).saldos;
