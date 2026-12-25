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

const INICIAL = 100_000_000;
const CLAUSULA_MINIMA = 1_000_000;
const DIA_MS = 86_400_000;
/** Las cláusulas se cierran este tiempo antes de cada jornada. */
const CIERRE_MS = DIA_MS;
const BLOQUEO_MS = 14 * DIA_MS;
const BLINDAJE_MS = DIA_MS;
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
  /** Menor y mayor valor del jugador en torno a ese día, si se conoce. */
  valor?: [number, number];
  /** Mayor valor en torno al día en que se le acabó el bloqueo tras este fichaje. */
  valorLibre?: number;
  /** Menor valor en los días en que se pudo hacer la oferta: caducan a los 3 días. */
  valorOferta?: number;
  /** En una salida, la última cláusula vista antes: solo si ya se vigilaba la liga. */
  clausulaVista?: number;
};

/** public/valores.json de la web: miles de euros por día desde `desde`. */
export type ValoresDiarios = { desde: string; valores: Record<string, (number | null)[]> };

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
  /** De las subidas dudosas: las que por el precio fueron cláusula y las que parecen ofertas. */
  porPrecio?: { claras: number; ofertas: number };
};

export type SaldoRival = {
  equipoId: string;
  min: number;
  max: number;
  /** Como `min`, sin contar como subida lo que parece una oferta. */
  suelo: number;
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
    porHabitos?: number | null;
    porPrecio?: number | null;
    /** Parte de las recompensas con la que cuadra el modelo por precio; fuera de 0 a 1, no cuadra. */
    cobro?: { precio: number } | null;
  } | null;
  /** Parte de las recompensas que se ha visto cobrar al equipo propio, siguiendo su saldo. */
  cobroVisto?: number | null;
  /** Desde cuándo es premium la liga (0, siempre); null si no lo es. */
  premium?: number | null;
  /** Dónde cae el saldo real propio, sin partida: 0 es el máximo y 1 el suelo. */
  tendencia?: number | null;
};

type Fichado = { equipo: string; en: number; precio: number; deLaLiga: boolean; valor?: [number, number]; valorLibre?: number };
type Cuenta = {
  inicial: number;
  neto: number;
  desde: number;
  /** Dinero inicial de más que se ha tenido que suponer para el máximo y el mínimo. */
  extraMax: number;
  extraMin: number;
  subidasSeguras: number;
  subidasPosibles: number;
  /** Las posibles menos las que parecen ofertas, con su propia corrección inicial. */
  subidasProbables: number;
  claras: number;
  ofertas: number;
  /** Momentos en que se sabe que estaba en negativo: el neto de entonces y lo subido después. */
  topes: { en: number; neto: number; extra: number; subidas: number }[];
  extraSuelo: number;
  premios: number;
  otrosPremios: number;
  ventas: number;
  compras: number;
  vendidoAManagers: number;
  compradoAManagers: number;
};

/**
 * Las ventas dudosas suelen ser subidas de verdad: pasado el bloqueo, nadie gana nada
 * ofreciendo más que una cláusula abierta. Cuántas lo son se mide con el equipo propio,
 * el único con saldo real. Es un solo caso: sirve para orientar, no como certeza.
 */
export function medirTendencia({ control }: Saldos): number | null {
  if (!control || control.max <= control.min) return null;
  const maximo = control.sinTope ?? control.max;
  if (control.real < control.min || control.real > control.max || maximo <= control.suelo) return null;
  return (maximo - control.real) / (maximo - control.suelo);
}

export const saldoProbable = (e: { min: number; max: number; suelo: number; sinTope?: number }, tendencia: number) => {
  const maximo = e.sinTope ?? e.max;
  return Math.max(e.min, Math.min(e.max, maximo - tendencia * (maximo - e.suelo)));
};

const enMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
/** Posición de ese día en las series de `v`. */
export const diaDe = (v: ValoresDiarios, en: number) =>
  Math.round((Date.parse(enMadrid.format(en)) - Date.parse(v.desde)) / DIA_MS);

/** Con pocos jugadores a la vista, pesa más la media de la liga: como si hubiera estos de más. */
const PESO_LIGA = 4;

/**
 * En el modelo por precio, lo que no parece una oferta fue una subida: nadie ofrece más que
 * una cláusula abierta. Los hábitos no sirven para eso, porque solo se miden en los jugadores
 * que siguen, y a los de cláusula sin subir ya se los llevaron.
 */
export const TODO_SUBIDAS = 1;

/** Saldo si esa parte de las ventas dudosas fueron subidas y se cobró esa parte de las recompensas. */
export const saldoConFrecuencia = (
  e: { min: number; max: number; sinTope?: number; desglose: Pick<Desglose, "subidas" | "diarias" | "porPrecio"> },
  frecuencia: number,
  /** Decidir por el precio las ventas que lo permiten, y solo el resto por frecuencia. */
  conPrecio = false,
  cobro = 0.5
) => {
  const [seguras, posibles] = e.desglose.subidas;
  const { claras, ofertas } = (conPrecio && e.desglose.porPrecio) || { claras: 0, ofertas: 0 };
  const subidas = claras + frecuencia * Math.max(0, posibles - seguras - claras - ofertas);
  return Math.round(Math.max(e.min, Math.min(e.max, (e.sinTope ?? e.max) - e.desglose.diarias * (1 - cobro) - subidas)));
};

/**
 * Qué parte de las recompensas tendría que haber cobrado el equipo propio para que el
 * modelo dé su saldo real. Fuera de 0 a 1 es imposible: el modelo no cuadra.
 */
export function cobroNecesario(
  e: { real: number; max: number; sinTope?: number; desglose: Pick<Desglose, "subidas" | "diarias" | "porPrecio"> },
  frecuencia: number,
  conPrecio = false
): number {
  const sinCobrar = saldoConFrecuencia({ ...e, min: -Infinity, max: Infinity, sinTope: e.sinTope ?? e.max }, frecuencia, conPrecio, 0);
  return (e.real - sinCobrar) / Math.max(1, e.desglose.diarias);
}

/** Parte de las recompensas que se supone cobrada: la vista en el equipo propio o la que hace cuadrar el modelo. */
export function cobroSupuesto(s: Pick<Saldos, "cobroVisto" | "sinPartida"> | null | undefined): number | null {
  const necesario = s?.sinPartida?.cobro?.precio;
  return s?.cobroVisto ?? (necesario == null ? null : Math.min(1, Math.max(0, necesario)));
}

/** Añade el valor de aquel día a los fichajes que aún no lo tienen. */
export function ponerValores(movimientos: Movimiento[], v: ValoresDiarios): Movimiento[] {
  return movimientos.map((m) => {
    if ((m.valor && m.valorLibre && (m.valorOferta || m.tipo !== TRASPASO)) || !m.jugador || ![COMPRA, TRASPASO].includes(m.tipo)) return m;
    const n = diaDe(v, m.en);
    const serie = v.valores[m.jugador];
    if (!serie) return m;
    // El valor cambia una vez al día y no se sabe si el fichaje fue antes o después.
    const cerca = (dia: number) => [dia - 1, dia, dia + 1].flatMap((i) => (serie[i] ? [serie[i] * 1000] : []));
    const valores = cerca(n);
    const libre = n + BLOQUEO_MS / DIA_MS;
    return {
      ...m,
      ...(!m.valor && serie[n] && { valor: [Math.min(...valores), Math.max(...valores)] as [number, number] }),
      ...(m.tipo === TRASPASO && serie[n] && {
        valorOferta: Math.min(...[-4, -3, -2, -1, 0, 1].flatMap((i) => (serie[n + i] ? [serie[n + i]! * 1000] : []))),
      }),
      ...(serie[libre] && { valorLibre: Math.max(...cerca(libre)) }),
    };
  });
}

/**
 * ¿Se vendió por la cláusula? Las subidas suelen ser de importes redondos, así que la
 * cláusula conserva las últimas cifras de la inicial: 13.993.631 → 15.993.631. Una
 * oferta que las repita es casi imposible (1 entre 1.000), salvo que el precio ya
 * fuera redondo: entonces no demuestra nada.
 */
function repiteCifras(precio: number, importe: number): boolean {
  return precio % 1000 !== 0 && importe >= precio && (importe - precio) % 1000 === 0;
}

/** Quien teclea una oferta suele poner una cifra redonda; una cláusula subida no la da. */
function pareceOferta(precio: number, importe: number): boolean {
  return importe % 100_000 === 0 && precio % 100_000 !== 0;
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

export function estimarSaldos(p: {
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
  ahora: number;
}): Saldos {
  const movs = [...p.movimientos].sort((a, b) => a.en - b.en);
  const inicio = movs[0]?.en ?? null;
  const base = {
    completo: p.completo && inicio !== null,
    movimientos: movs.length,
    desde: inicio === null ? null : new Date(inicio).toISOString(),
  };
  const clausulas = { pagadas: 0, acertadas: 0 };
  if (!base.completo || inicio === null) return { ...base, equipos: [], clausulas, control: null };

  const cuentaNueva = (inicial: number, desde: number): Cuenta => ({
    inicial, neto: 0, desde, extraMax: 0, extraMin: 0, subidasSeguras: 0, subidasPosibles: 0,
    subidasProbables: 0, extraSuelo: 0, claras: 0, ofertas: 0, topes: [],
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
  const cobrable = (desde: number, hasta: number) => {
    let total = 0;
    for (let en = desde; en <= hasta; en += DIA_MS) {
      const r = recompensas.findLast((x) => x.en <= en) ?? recompensas[0];
      total += r.veces * (premium !== null && en >= premium ? r.premium : r.normal);
    }
    return total;
  };
  const minimoDe = (c: Cuenta) => c.inicial + c.neto + c.extraMin - c.subidasPosibles;
  const sueloDe = (c: Cuenta) => c.inicial + c.neto + c.extraSuelo - c.subidasProbables;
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
  const alMenos = (c: Cuenta, importe: number, en: number) => {
    c.extraMin += Math.max(0, importe - minimoDe(c));
    c.extraSuelo += Math.max(0, importe - sueloDe(c));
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
        c.topes.push({ en, neto: c.neto, extra: 0, subidas: 0 });
        // Si ni el mínimo llegaba a cero, faltaba algún gasto por contar.
        c.extraMin -= Math.max(0, minimoDe(c));
        c.extraSuelo -= Math.max(0, sueloDe(c));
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

  /** Apunta lo gastado en subir la cláusula de un jugador mientras fue de `equipo`. */
  const cerrarEtapa = (equipo: string, jugador: string, hasta: number, clausula: number | null, cierta = true, probable = true) => {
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
      const minima = Math.max(suyo.precio, CLAUSULA_MINIMA, suyo.valor?.[0] ?? 0);
      posible = Math.max(vista, (clausula - minima) / 2);
      if (!cierta) segura = vista;
      else if (suyo.valor) segura = Math.max(vista, (clausula - Math.max(minima, suyo.valor[1])) / 2);
      // Sin saber el valor: a LaLiga no se le compra por debajo; por cláusula sí puede pasar.
      else if (suyo.deLaLiga) segura = Math.max(vista, (clausula - minima * MARGEN_VALOR) / 2);
    }
    c.subidasSeguras += segura;
    c.subidasPosibles += posible;
    c.subidasProbables += probable ? posible : segura;
    // Bajo un tope solo cuenta lo que seguro que se subió después de él.
    for (const t of c.topes) t.subidas += suyo && suyo.en >= t.en ? segura : vistas(equipo, jugador, t.en, hasta);
    return posible - segura;
  };

  for (const m of movs) {
    aplicarJornadas(m.en);
    aplicarPartidas(m.en);
    const uno = equipoDe(m.usuario1);
    const dos = equipoDe(m.usuario2);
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
      if (uno && m.jugador) cerrarEtapa(uno, m.jugador, m.en, m.clausulaVista ?? null);
      sumar(uno, m.importe, "ventas");
      if (m.jugador) fichados.delete(m.jugador);
    } else if (m.tipo === COMPRA) {
      sumar(uno, -m.importe, "compras");
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: true, valor: m.valor, valorLibre: m.valorLibre });
    } else if (m.tipo === TRASPASO) {
      // Sin haber visto la cláusula, solo pudo pagarse si pasó el bloqueo y no costó
      // menos que la inicial. Aun así pudo ser una oferta aceptada.
      const previo = m.jugador ? fichados.get(m.jugador) : undefined;
      const vista = m.clausulaVista !== undefined;
      const pudoSer = vista ? m.importe === m.clausulaVista :
        !!previo &&
        previo.equipo === dos &&
        m.en - previo.en >= BLOQUEO_MS &&
        !clausulasCerradas(m.en) &&
        !(m.en - (blindados.get(m.jugador!) ?? -Infinity) < BLINDAJE_MS) &&
        m.importe >= Math.max(previo.precio, CLAUSULA_MINIMA);
      const segura = pudoSer && (vista || repiteCifras(previo!.precio, m.importe) || imposibleComoOferta(m));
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
        const oferta = !!previo && pareceOferta(previo.precio, m.importe);
        const dudoso = cerrarEtapa(dos, m.jugador, m.en, m.clausulaVista ?? (pudoSer ? m.importe : null), vista || segura, !oferta);
        const vendedor = cuentas.get(dos);
        if (vendedor && !vista && !segura) {
          if (pagadoPorDebajo(m)) vendedor.claras += dudoso;
          else if (oferta) vendedor.ofertas += dudoso;
        }
      }
      sumar(uno, -m.importe, "compradoAManagers");
      sumar(dos, m.importe, "vendidoAManagers");
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: false, valor: m.valor, valorLibre: m.valorLibre });
      else if (m.jugador) fichados.delete(m.jugador);
    }
  }
  aplicarJornadas(p.ahora);
  aplicarPartidas(Infinity);
  for (const j of p.jugadores) cerrarEtapa(j.equipoId, j.id, p.ahora, j.clausula);

  const gestion = new Map([...cuentas.keys()].map((id) => [id, { conMotivo: 0, subidos: 0, pagado: 0, valor: 0 }]));
  for (const j of p.jugadores) {
    const f = fichados.get(j.id);
    const g = gestion.get(j.equipoId);
    if (!g || !j.clausula || f?.equipo !== j.equipoId || !f.valor || !f.valorLibre) continue;
    const inicial = Math.max(f.precio, CLAUSULA_MINIMA, f.valor[1]);
    // Si valía menos que la cláusula no corría peligro, y no subirla no dice nada.
    if (p.ahora - f.en < BLOQUEO_MS || f.valorLibre <= inicial) continue;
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
    suelo: Math.round(sueloDe(c)),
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
      porPrecio: { claras: Math.round(c.claras), ofertas: Math.round(c.ofertas) },
    },
  }));
  const mio = equipos.find((e) => e.equipoId === p.propio?.equipoId);
  const contados = [PUNTOS, ...OTROS_INGRESOS, TRASPASO, CESION, COMPRA, VENTA];
  return {
    ...base,
    sinContar: [...new Set(movs.filter((m) => m.importe && !contados.includes(m.tipo)).map((m) => m.tipo))],
    equipos: equipos.filter((e) => e !== mio),
    clausulas,
    premium,
    control: mio && p.propio ? { real: p.propio.saldo, min: mio.min, max: mio.max, suelo: mio.suelo, sinTope: mio.sinTope, negativas: mio.negativas, desglose: mio.desglose, partida: mio.partida, habitos: mio.habitos } : null,
  };
}
