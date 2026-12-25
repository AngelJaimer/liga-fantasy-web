/**
 * Lo más probable para cada saldo, con su margen: miles de historias posibles.
 *
 * El tablón deja cosas sin saber. En vez de elegir una respuesta para todas, cada historia
 * las sortea: si cada venta dudosa pagó una cláusula subida, cuánto se gastó en subir a
 * quien luego se vendió a LaLiga y cuántas recompensas se cobraron. Las que se
 * contradicen con lo que sí se sabe (puntuó sin estar en negativo, pagó una cláusula al
 * contado) pesan menos, y las que aciertan el saldo propio pesan más: así la liga entera
 * aprende del único saldo real que se conoce, sin tomarlo como la regla de todos.
 */

export type Duda = {
  /** Lo que costó subir la cláusula, si fue eso. */
  coste: number;
  /** Cuánto más se parece a una cláusula que a una oferta: 1 es que no se distingue. */
  indicio: number;
};

/** Vendido a LaLiga cuando ya se lo podían llevar: quizá antes le subieron la cláusula. */
export type Oculta = { motivo: boolean; inicial: number; valor: number };

/** Lo que se sabe de un equipo en un momento, con las dudas que ya habían ocurrido. */
type Momento = { diarias: number; dudas: number; ocultas: number };

export type Evidencia = {
  equipoId: string;
  /** Todo lo seguro: inicial, movimientos y subidas vistas. */
  saldo: number;
  /** Subidas que se conocen salvo por el valor exacto de aquel día. */
  margen: number;
  /** Recompensas posibles, y las de los días en que se le vio hacer algo. */
  diarias: number;
  activas: number;
  dudas: Duda[];
  ocultas: Oculta[];
  /** Entonces tenía al menos `minimo`. */
  minimos: (Momento & { saldo: number; minimo: number })[];
  /** Entonces estaba en negativo; `despues` es lo seguro que ha ganado desde ese día. */
  topes: (Momento & { saldo: number; despues: number; diariasDespues: number })[];
};

/** De quien ya no estaba bloqueado y se le conoce la cláusula: cuánto la subieron, en partes de su valor. */
export type Nivel = { motivo: boolean; subida: number };

/** Ocho de cada diez historias caen entre `bajo` y `alto`; la mitad, por debajo de `medio`. */
export type Probable = { bajo: number; medio: number; alto: number; cobro: number };

const HISTORIAS = 2000;
/** Lo que se puede fallar con el saldo propio por cosas que no se modelan. */
const RUIDO = 4e6;
/** Dinero inicial de más por una plantilla floja: cuanto más haga falta, menos creíble. */
const EXTRA = 5e6;

/** Cuánto pudo gastarse en quien acabó en LaLiga no lo dice nadie: se admite desde muy poco hasta el doble o más. */
const CENTRO = 0.3;
const ANCHO = 0.6;
const DISTINTOS = 0.5;

/** Cada rival enseña algo de la liga, pero ninguno es la liga: su prueba cuenta a medias. */
const PISTA = 0.5;

/** Siempre los mismos sorteos: si no, el saldo cambiaría en cada repaso sin haber pasado nada. */
function crearAzar(semilla: number) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lo común a toda la liga en una historia. */
type Liga = {
  /** Parte de las ventas dudosas que fueron subidas. */
  subidas: number;
  /** Cuánto se subió a los que acabaron en LaLiga, frente a los que siguen: 1 es lo mismo. */
  ocultas: number;
  /** Recompensas cobradas en los días en que se entra a jugar. */
  cobro: number;
};

const campana = (azar: () => number) => Math.sqrt(-2 * Math.log(1 - azar())) * Math.cos(2 * Math.PI * azar());

function contar(e: Evidencia, liga: Liga, cobro: number, niveles: { si: number[]; no: number[] }, azar: () => number) {
  // Cada mánager es distinto: su costumbre se aleja algo de la de la liga.
  const razon = (liga.subidas / (1 - liga.subidas)) * Math.exp(0.7 * campana(azar));
  const escala = liga.ocultas * Math.exp(DISTINTOS * campana(azar));
  const dudas = [0];
  for (const d of e.dudas) {
    const x = razon * d.indicio;
    dudas.push(dudas.at(-1)! + (azar() < x / (1 + x) ? d.coste : 0));
  }
  const ocultas = [0];
  for (const o of e.ocultas) {
    const lista = o.motivo ? niveles.si : niveles.no;
    // Se copia lo que se hizo con otro parecido que sí se ve.
    const nivel = azar() < escala ? lista[Math.floor(azar() * lista.length)] : 0;
    ocultas.push(ocultas.at(-1)! + (nivel * Math.max(1, escala) * o.valor) / 2);
  }
  const gastado = (m: Momento) => dudas[m.dudas] + ocultas[m.ocultas];
  const total = gastado({ diarias: 0, dudas: e.dudas.length, ocultas: e.ocultas.length });
  let falta = 0;
  for (const m of e.minimos) falta = Math.max(falta, m.minimo - (m.saldo + cobro * m.diarias - gastado(m)));
  let saldo = e.saldo - azar() * e.margen + cobro * e.diarias - total + falta;
  let sobra = 0;
  for (const t of e.topes) {
    sobra = Math.max(sobra, t.saldo + cobro * t.diarias - gastado(t) + falta);
    saldo = Math.min(saldo, t.despues + cobro * t.diariasDespues - (total - gastado(t)));
  }
  return { saldo, peso: Math.exp(-(falta + sobra) / EXTRA) };
}

function resumir(historias: { saldo: number; peso: number; cobro: number }[]): Probable {
  const orden = [...historias].sort((a, b) => a.saldo - b.saldo);
  const total = orden.reduce((n, h) => n + h.peso, 0) || 1;
  const cuantil = (q: number) => {
    let suma = 0;
    return Math.round((orden.find((h) => (suma += h.peso) >= q * total) ?? orden.at(-1)!).saldo);
  };
  return {
    bajo: cuantil(0.1),
    medio: cuantil(0.5),
    alto: cuantil(0.9),
    cobro: orden.reduce((n, h) => n + h.peso * h.cobro, 0) / total,
  };
}

export function estimarProbables(p: {
  evidencias: Evidencia[];
  niveles: Nivel[];
  propio: { equipoId: string; saldo: number } | null;
  /** Parte de las recompensas que se ha visto cobrar al equipo propio. */
  cobroVisto?: number | null;
}): { equipos: Record<string, Probable>; /** El propio sin mirar su saldo real: la prueba. */ aCiegas: Probable | null } {
  const azar = crearAzar(20260804);
  // Unos pocos casos supuestos, por si la liga aún no ha enseñado ninguno.
  const niveles = {
    si: [0, 0.2, 0.4, ...p.niveles.filter((n) => n.motivo).map((n) => n.subida)],
    no: [0, 0, 0.1, ...p.niveles.filter((n) => !n.motivo).map((n) => n.subida)],
  };
  /** Más cerca de 1 cuanto mayor es `n`: la media es n / (n + 1). */
  const cercaDeUno = (n: number) => Math.min(0.999, azar() ** (1 / n));
  const cobroDe = (e: Evidencia, liga: Liga, resto: number) => {
    const activa = e.diarias ? e.activas / e.diarias : 0;
    return liga.cobro * activa + resto * (1 - activa);
  };

  const mio = p.propio && p.evidencias.find((e) => e.equipoId === p.propio!.equipoId);
  const rivales = p.evidencias.filter((e) => e !== mio);
  // Lo que se sabe de cada rival (cuándo tuvo dinero y cuándo no) también dice cómo es la liga.
  const conPistas = rivales.filter((e) => e.minimos.length + e.topes.length > 0);
  const comunes: (Liga & { peso: number })[] = [];
  const propias: { saldo: number; peso: number; cobro: number }[] = [];
  for (let i = 0; i < HISTORIAS; i++) {
    const liga = { subidas: Math.max(0.001, cercaDeUno(5)), ocultas: Math.exp(CENTRO + ANCHO * campana(azar)), cobro: cercaDeUno(4) };
    let peso = 1;
    if (mio) {
      const visto = p.cobroVisto;
      const cobro = visto == null ? cobroDe(mio, liga, cercaDeUno(3)) : Math.min(1, Math.max(0, visto + 0.1 * (azar() - 0.5)));
      const h = contar(mio, liga, cobro, niveles, azar);
      propias.push({ ...h, cobro });
      // Con colas anchas: un fallo grande resta crédito, pero no manda él solo.
      const z = (h.saldo - p.propio!.saldo) / RUIDO;
      peso = h.peso * (1 + (z * z) / 3) ** -2;
    }
    for (const e of conPistas) peso *= contar(e, liga, cobroDe(e, liga, azar()), niveles, azar).peso ** PISTA;
    comunes.push({ ...liga, peso });
  }
  // Se repiten las que mejor explican el saldo propio, en proporción a su peso.
  const total = comunes.reduce((n, c) => n + c.peso, 0);
  const elegidas: Liga[] = [];
  let suma = 0;
  let siguiente = azar();
  for (const c of comunes) {
    suma += (c.peso / total) * HISTORIAS;
    for (; siguiente < suma; siguiente++) elegidas.push(c);
  }

  const equipos: Record<string, Probable> = {};
  for (const e of rivales) {
    equipos[e.equipoId] = resumir(
      elegidas.map((liga) => {
        const cobro = cobroDe(e, liga, azar());
        return { ...contar(e, liga, cobro, niveles, azar), cobro };
      })
    );
  }
  return { equipos, aCiegas: propias.length ? resumir(propias) : null };
}
