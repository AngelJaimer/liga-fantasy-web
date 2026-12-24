/**
 * Saldo estimado de cada mánager a partir del tablón de la liga.
 *
 * La API solo enseña el saldo propio, pero el tablón publica casi todo el dinero
 * que se mueve. Lo que no publica obliga a dar un rango:
 *  - la recompensa diaria (100.000 € al día, si se cobra): sube el máximo;
 *  - las subidas de cláusula (cuestan la mitad de lo que suben): bajan el mínimo;
 *  - la compensación inicial por una plantilla floja: solo se descubre cuando un
 *    mánager paga una cláusula que no cabía en la estimación.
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
};

/** Subida de cláusula vista al comparar dos lecturas de la misma plantilla. */
export type Subida = { equipoId: string; jugadorId: string; en: number; coste: number };

export type SaldoRival = { equipoId: string; min: number; max: number };

export type Saldos = {
  /** false mientras se descarga el historial: sin él no se estima nada. */
  completo: boolean;
  movimientos: number;
  /** ISO del primer movimiento del tablón. */
  desde: string | null;
  equipos: SaldoRival[];
  /** Cláusulas pagadas, y cuántas cabían en el máximo estimado justo antes. */
  clausulas: { pagadas: number; acertadas: number };
  /** El mismo cálculo con el equipo conectado, frente a su saldo real. */
  control: { real: number; min: number; max: number } | null;
};

type Fichado = { equipo: string; en: number; precio: number; deLaLiga: boolean };
type Cuenta = {
  neto: number;
  desde: number;
  /** Dinero inicial de más que se ha tenido que suponer para el máximo y el mínimo. */
  extraMax: number;
  extraMin: number;
  subidasSeguras: number;
  subidasPosibles: number;
};

type Plantilla = { id: string; equipoId: string; clausula: number | null };

export function detectarSubidas(antes: Plantilla[], ahora: Plantilla[], en: number): Subida[] {
  const previas = new Map(antes.map((j) => [`${j.equipoId}/${j.id}`, j.clausula]));
  return ahora.flatMap((j) => {
    const previa = previas.get(`${j.equipoId}/${j.id}`);
    if (!previa || !j.clausula || j.clausula <= previa) return [];
    return [{ equipoId: j.equipoId, jugadorId: j.id, en, coste: (j.clausula - previa) / 2 }];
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

  const cuentas = new Map<string, Cuenta>(
    Object.values(p.usuarios).map((id) => [
      id,
      { neto: 0, desde: inicio, extraMax: 0, extraMin: 0, subidasSeguras: 0, subidasPosibles: 0 },
    ])
  );
  const fichados = new Map<string, Fichado>();
  const equipoDe = (usuario: string | null) => (usuario ? (p.usuarios[usuario] ?? null) : null);
  const sumar = (equipo: string | null, importe: number) => {
    const c = equipo ? cuentas.get(equipo) : undefined;
    if (c) c.neto += importe;
  };
  const diarias = (c: Cuenta, hasta: number) =>
    Math.max(0, Math.floor((hasta - c.desde) / DIA_MS) + 1) * DIARIA;
  const vistas = (equipo: string, jugador: string, desde: number, hasta: number) =>
    p.subidas
      .filter((s) => s.equipoId === equipo && s.jugadorId === jugador && s.en >= desde && s.en <= hasta)
      .reduce((n, s) => n + s.coste, 0);

  /** Apunta lo gastado en subir la cláusula de un jugador mientras fue de `equipo`. */
  const cerrarEtapa = (equipo: string, jugador: string, hasta: number, clausula: number | null) => {
    const c = cuentas.get(equipo);
    if (!c) return;
    const f = fichados.get(jugador);
    const suyo = f?.equipo === equipo ? f : null;
    const vista = vistas(equipo, jugador, suyo?.en ?? 0, hasta);
    let segura = vista;
    let posible = vista;
    // De la plantilla inicial no se sabe con qué cláusula empezó.
    if (suyo && clausula) {
      const minima = Math.max(suyo.precio, CLAUSULA_MINIMA);
      posible = Math.max(vista, (clausula - minima) / 2);
      // A LaLiga no se le compra por debajo del valor; por cláusula sí puede pasar.
      if (suyo.deLaLiga) segura = Math.max(vista, (clausula - minima * MARGEN_VALOR) / 2);
    }
    c.subidasSeguras += segura;
    c.subidasPosibles += posible;
  };

  for (const m of movs) {
    const uno = equipoDe(m.usuario1);
    const dos = equipoDe(m.usuario2);
    if (INGRESOS.includes(m.tipo)) sumar(uno, m.importe);
    else if (m.tipo === ALTA) {
      const c = uno ? cuentas.get(uno) : undefined;
      if (c) c.desde = m.en;
    } else if (m.tipo === CESION) {
      sumar(uno, m.importe);
      sumar(dos, -m.importe);
    } else if (m.tipo === VENTA) {
      if (uno && m.jugador) cerrarEtapa(uno, m.jugador, m.en, null);
      sumar(uno, m.importe);
      if (m.jugador) fichados.delete(m.jugador);
    } else if (m.tipo === COMPRA) {
      sumar(uno, -m.importe);
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: true });
    } else if (m.tipo === TRASPASO) {
      // El tablón no distingue una cláusula de un traspaso pactado. Solo puede ser
      // cláusula si pasó el bloqueo y no se pagó menos que la cláusula inicial.
      const previo = m.jugador ? fichados.get(m.jugador) : undefined;
      const esClausula =
        !!previo &&
        previo.equipo === dos &&
        m.en - previo.en >= BLOQUEO_MS &&
        m.importe >= Math.max(previo.precio, CLAUSULA_MINIMA);
      const c = uno ? cuentas.get(uno) : undefined;
      if (esClausula && c) {
        // Una cláusula no se puede pagar a crédito: el dinero estaba ahí.
        const minimo = INICIAL + c.neto + c.extraMin;
        const maximo = INICIAL + c.neto + c.extraMax + diarias(c, m.en);
        clausulas.pagadas++;
        if (m.importe <= maximo) clausulas.acertadas++;
        c.extraMax += Math.max(0, m.importe - maximo);
        c.extraMin += Math.max(0, m.importe - minimo);
      }
      if (dos && m.jugador) cerrarEtapa(dos, m.jugador, m.en, esClausula ? m.importe : null);
      sumar(uno, -m.importe);
      sumar(dos, m.importe);
      if (uno && m.jugador) fichados.set(m.jugador, { equipo: uno, en: m.en, precio: m.importe, deLaLiga: false });
      else if (m.jugador) fichados.delete(m.jugador);
    }
  }
  for (const j of p.jugadores) cerrarEtapa(j.equipoId, j.id, p.ahora, j.clausula);

  const equipos = [...cuentas].map(([equipoId, c]) => ({
    equipoId,
    min: Math.round(INICIAL + c.neto + c.extraMin - c.subidasPosibles),
    max: Math.round(INICIAL + c.neto + c.extraMax + diarias(c, p.ahora) - c.subidasSeguras),
  }));
  const mio = equipos.find((e) => e.equipoId === p.propio?.equipoId);
  return {
    ...base,
    equipos: equipos.filter((e) => e !== mio),
    clausulas,
    control: mio && p.propio ? { real: p.propio.saldo, min: mio.min, max: mio.max } : null,
  };
}
