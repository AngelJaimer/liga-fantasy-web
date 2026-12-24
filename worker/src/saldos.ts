/**
 * Saldo estimado de cada mánager a partir del tablón de la liga.
 *
 * La API solo enseña el saldo propio, pero el tablón publica casi todo el dinero
 * que se mueve. Lo que no publica obliga a dar un rango:
 *  - la recompensa diaria (100.000 € al día, si se cobra): sube el máximo;
 *  - las subidas de cláusula (cuestan la mitad de lo que suben): bajan el mínimo;
 *  - la compensación inicial por una plantilla floja: solo se descubre cuando un
 *    mánager paga una cláusula que no cabía en la estimación.
 *  - los traspasos entre mánagers: el tablón no dice si fue la cláusula o una oferta
 *    aceptada. Desde que se vigila la liga se sabe por la última cláusula vista; en los
 *    anteriores, lo que pagaron de más puede ser una subida o no serlo.
 * Con un saldo real conocido (`partidas`) se cuenta desde él y casi no hay rango.
 * Para que el rango no sea enorme hace falta el valor del día de cada fichaje (`valor`).
 *
 * Reglas medidas por PlatanosVerdes/laliga-fantasy (docs/clauses.md): al fichar, la
 * cláusula es el mayor de precio y valor, con un mínimo de 1 M; después solo cambia
 * si el dueño paga.
 */

const INICIAL = 100_000_000;
const DIARIA = 100_000;
const CLAUSULA_MINIMA = 1_000_000;
const DIA_MS = 86_400_000;
const BLOQUEO_MS = 14 * DIA_MS;
/** Entre pujar y fichar cambia el valor: hasta aquí no se da por segura una subida. */
const MARGEN_VALOR = 1.05;

const TRASPASO = 1;
const CESION = 2;
const ALTA = 9;
const COMPRA = 31;
const VENTA = 33;
/** Jornada, once ideal y ajustes: siempre ingresos de user1. */
const INGRESOS = [6, 12, 20, 21, 22, 23, 24];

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
  /** En una salida, la última cláusula vista antes: solo si ya se vigilaba la liga. */
  clausulaVista?: number;
};

/** public/valores.json de la web: miles de euros por día desde `desde`. */
export type ValoresDiarios = { desde: string; valores: Record<string, (number | null)[]> };

/** Subida de cláusula vista al comparar dos lecturas de la misma plantilla. */
export type Subida = { equipoId: string; jugadorId: string; en: number; coste: number };

/** Saldo real conocido en un momento: lo anterior deja de importar. */
export type Partida = { saldo: number; en: number };

export type Desglose = {
  premios: number;
  ventas: number;
  compras: number;
  vendidoAManagers: number;
  compradoAManagers: number;
  /** Lo gastado en subir cláusulas: mínimo y máximo. */
  subidas: [number, number];
  /** Recompensa diaria si la cobró todos los días. */
  diarias: number;
};

export type SaldoRival = { equipoId: string; min: number; max: number; desglose: Desglose; partida: Partida | null };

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
  control: { real: number; min: number; max: number; desglose: Desglose; partida: Partida | null } | null;
  /** Dónde cae el saldo real propio en el rango sin partida: 0 es el máximo y 1 el mínimo. */
  tendencia?: number | null;
};

type Fichado = { equipo: string; en: number; precio: number; deLaLiga: boolean; valor?: [number, number] };
type Cuenta = {
  inicial: number;
  neto: number;
  desde: number;
  /** Dinero inicial de más que se ha tenido que suponer para el máximo y el mínimo. */
  extraMax: number;
  extraMin: number;
  subidasSeguras: number;
  subidasPosibles: number;
  premios: number;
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
  const t = (control.max - control.real) / (control.max - control.min);
  return t >= 0 && t <= 1 ? t : null;
}

/** Añade el valor de aquel día a los fichajes que aún no lo tienen. */
export function ponerValores(movimientos: Movimiento[], v: ValoresDiarios): Movimiento[] {
  const inicio = Date.parse(v.desde);
  const enMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
  return movimientos.map((m) => {
    if (m.valor || !m.jugador || ![COMPRA, TRASPASO].includes(m.tipo)) return m;
    const n = Math.round((Date.parse(enMadrid.format(m.en)) - inicio) / DIA_MS);
    const serie = v.valores[m.jugador];
    if (!serie?.[n]) return m;
    // El valor cambia una vez al día y no se sabe si el fichaje fue antes o después.
    const cerca = [n - 1, n, n + 1].flatMap((i) => (serie[i] ? [serie[i] * 1000] : []));
    return { ...m, valor: [Math.min(...cerca), Math.max(...cerca)] };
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
    premios: 0, ventas: 0, compras: 0, vendidoAManagers: 0, compradoAManagers: 0,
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
  const fichados = new Map<string, Fichado>();
  const equipoDe = (usuario: string | null) => (usuario ? (p.usuarios[usuario] ?? null) : null);
  type Concepto = "premios" | "ventas" | "compras" | "vendidoAManagers" | "compradoAManagers";
  const sumar = (equipo: string | null, importe: number, concepto: Concepto) => {
    const c = equipo ? cuentas.get(equipo) : undefined;
    if (!c) return;
    c.neto += importe;
    c[concepto] += Math.abs(importe);
  };
  const diarias = (c: Cuenta, hasta: number) =>
    Math.max(0, Math.floor((hasta - c.desde) / DIA_MS) + 1) * DIARIA;
  const vistas = (equipo: string, jugador: string, desde: number, hasta: number) =>
    p.subidas
      .filter((s) => s.equipoId === equipo && s.jugadorId === jugador && s.en >= desde && s.en <= hasta)
      .reduce((n, s) => n + s.coste, 0);

  /** Apunta lo gastado en subir la cláusula de un jugador mientras fue de `equipo`. */
  const cerrarEtapa = (equipo: string, jugador: string, hasta: number, clausula: number | null, cierta = true) => {
    const c = cuentas.get(equipo);
    if (!c) return;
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
  };

  for (const m of movs) {
    aplicarPartidas(m.en);
    const uno = equipoDe(m.usuario1);
    const dos = equipoDe(m.usuario2);
    if (INGRESOS.includes(m.tipo)) sumar(uno, m.importe, "premios");
    else if (m.tipo === ALTA) {
      const c = uno ? cuentas.get(uno) : undefined;
      if (c) c.desde = m.en;
    } else if (m.tipo === CESION) {
      sumar(uno, m.importe, "ventas");
      sumar(dos, -m.importe, "compras");
    } else if (m.tipo === VENTA) {
      if (uno && m.jugador) cerrarEtapa(uno, m.jugador, m.en, m.clausulaVista ?? null);
      sumar(uno, m.importe, "ventas");
      if (m.jugador) fichados.delete(m.jugador);
    } else if (m.tipo === COMPRA) {
      sumar(uno, -m.importe, "compras");
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: true, valor: m.valor });
    } else if (m.tipo === TRASPASO) {
      // Sin haber visto la cláusula, solo pudo pagarse si pasó el bloqueo y no costó
      // menos que la inicial. Aun así pudo ser una oferta aceptada.
      const previo = m.jugador ? fichados.get(m.jugador) : undefined;
      const vista = m.clausulaVista !== undefined;
      const pudoSer = vista ? m.importe === m.clausulaVista :
        !!previo &&
        previo.equipo === dos &&
        m.en - previo.en >= BLOQUEO_MS &&
        m.importe >= Math.max(previo.precio, CLAUSULA_MINIMA);
      const segura = pudoSer && (vista || repiteCifras(previo!.precio, m.importe));
      const c = uno ? cuentas.get(uno) : undefined;
      if (pudoSer && c) {
        // Una cláusula no se puede pagar a crédito: el dinero estaba ahí.
        const minimo = c.inicial + c.neto + c.extraMin - c.subidasPosibles;
        const maximo = c.inicial + c.neto + c.extraMax + diarias(c, m.en) - c.subidasSeguras;
        // Con un saldo conocido no hay dinero inicial que descubrir: si no cabe, es un fallo.
        const corregir = !aplicadas.has(uno!);
        if (corregir) c.extraMax += Math.max(0, m.importe - maximo);
        if (segura) {
          clausulas.pagadas++;
          if (m.importe <= maximo) clausulas.acertadas++;
          if (corregir) c.extraMin += Math.max(0, m.importe - minimo);
        }
      }
      if (dos && m.jugador) {
        cerrarEtapa(dos, m.jugador, m.en, m.clausulaVista ?? (pudoSer ? m.importe : null), vista || segura);
      }
      sumar(uno, -m.importe, "compradoAManagers");
      sumar(dos, m.importe, "vendidoAManagers");
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: false, valor: m.valor });
      else if (m.jugador) fichados.delete(m.jugador);
    }
  }
  aplicarPartidas(Infinity);
  for (const j of p.jugadores) cerrarEtapa(j.equipoId, j.id, p.ahora, j.clausula);

  const equipos = [...cuentas].map(([equipoId, c]) => ({
    equipoId,
    min: Math.round(c.inicial + c.neto + c.extraMin - c.subidasPosibles),
    max: Math.round(c.inicial + c.neto + c.extraMax + diarias(c, p.ahora) - c.subidasSeguras),
    partida: aplicadas.get(equipoId) ?? null,
    desglose: {
      premios: c.premios,
      ventas: c.ventas,
      compras: c.compras,
      vendidoAManagers: c.vendidoAManagers,
      compradoAManagers: c.compradoAManagers,
      subidas: [Math.round(c.subidasSeguras), Math.round(c.subidasPosibles)] as [number, number],
      diarias: diarias(c, p.ahora),
    },
  }));
  const mio = equipos.find((e) => e.equipoId === p.propio?.equipoId);
  return {
    ...base,
    equipos: equipos.filter((e) => e !== mio),
    clausulas,
    control: mio && p.propio ? { real: p.propio.saldo, min: mio.min, max: mio.max, desglose: mio.desglose, partida: mio.partida } : null,
  };
}
