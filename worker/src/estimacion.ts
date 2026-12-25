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
export type Oculta = {
  /** De quién era. */
  equipoId: string;
  /** Lo que valía al acabársele el bloqueo. */
  valor: number;
  /** Los que pasó desde entonces sin que nadie se lo llevara. */
  dias: number;
};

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

/** Uno del que se sabe lo que había costado subir su cláusula (0 si no se subió). */
export type Nivel = Oculta & {
  coste: number;
  /** Se lo llevó otro mánager y pudo ser una oferta. */
  dudoso?: boolean;
  /** Vendido a LaLiga después de haber visto su cláusula: es justo lo que se busca. */
  vendido?: boolean;
};

/**
 * Traspasos con la cláusula abierta. Cuando costaba más que el valor se podía ofrecer menos:
 * cuántas veces se hizo dice cuántas ofertas puede haber entre las ventas dudosas.
 */
export type Abiertas = { total: number; podian: number; ofertas: number };

/** Ocho de cada diez historias caen entre `bajo` y `alto`; la mitad, por debajo de `medio`. */
export type Probable = { bajo: number; medio: number; alto: number; cobro: number };

const HISTORIAS = 2000;
/** Lo que se puede fallar con el saldo propio por cosas que no se modelan. */
const RUIDO = 4e6;
/** Dinero inicial de más por una plantilla floja: cuanto más haga falta, menos creíble. */
const EXTRA = 5e6;

const PARECIDOS = 25;
/** Haber aguantado parecido sin que se lo llevaran importa más que valer parecido. */
const PESO_DIAS = 3;
/** Cada mánager tiene sus costumbres: antes que en los demás, se mira en lo que hizo él. */
const PESO_DUENO = 1.5;
/** Lo que pesa cada venta a LaLiga con la cláusula vista frente a uno que se llevó otro. */
const PESO_VENDIDO = 3;
/** Como si se hubieran visto ya estas ocasiones de ofrecer menos y nadie lo hubiera hecho. */
const SUPUESTAS = 5;
/**
 * Cuánto se gastó en quien acabó en LaLiga, frente a otros parecidos. Se parte de algo menos,
 * porque no se suele vender a quien se acaba de proteger, y se admite de la cuarta parte al triple.
 */
const CENTRO = -0.5;
const ANCHO = 0.9;
const DISTINTOS = 0.5;

/** Cada rival enseña algo de la liga, pero ninguno es la liga: su prueba cuenta a medias. */
const PISTA = 0.5;
/** Sorteos por historia para que quepa en lo que se sabe que tiene hoy. */
const INTENTOS = 20;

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

function contar(e: Evidencia, liga: Liga, cobro: number, parecidos: Map<Oculta, number[]>, azar: () => number) {
  // Cada mánager es distinto: su costumbre se aleja algo de la de la liga.
  const razon = (liga.subidas / (1 - liga.subidas)) * Math.exp(0.7 * campana(azar));
  const escala = liga.ocultas * Math.exp(DISTINTOS * campana(azar));
  const dudas = [0];
  for (const d of e.dudas) {
    const x = razon * d.indicio;
    dudas.push(dudas.at(-1)! + (azar() < x / (1 + x) ? d.coste : 0));
  }
  const sortear = () => {
    const suma = [0];
    for (const o of e.ocultas) {
      // Se copia lo que se hizo con otro parecido que sí se ve.
      const lista = parecidos.get(o)!;
      const coste = azar() < escala ? lista[Math.floor(azar() * lista.length)] : 0;
      suma.push(suma.at(-1)! + coste * Math.max(1, escala));
    }
    return suma;
  };
  let ocultas = sortear();
  // Lo que se sabe que tiene hoy no se corrige: se busca una historia que acabe por encima.
  const cabe = Math.min(
    ...e.minimos
      .filter((m) => m.dudas === e.dudas.length && m.ocultas === e.ocultas.length)
      .map((m) => m.saldo + cobro * m.diarias - m.minimo - dudas.at(-1)!)
  );
  for (let i = 0; i < INTENTOS && ocultas.at(-1)! > cabe; i++) ocultas = sortear();
  const gastado = (m: Momento) => dudas[m.dudas] + ocultas[m.ocultas];
  const total = gastado({ diarias: 0, dudas: e.dudas.length, ocultas: e.ocultas.length });
  // Nadie sube cláusulas con un dinero que no tiene: si no llega, esa parte de lo que no se ve
  // no se gastó. Una venta dudosa, en cambio, fue subida o no: si no cabe, la historia pesa menos.
  let falta = 0;
  let sinExplicar = 0;
  for (const m of e.minimos) {
    const hueco = m.minimo - (m.saldo + cobro * m.diarias);
    falta = Math.max(falta, hueco + gastado(m));
    sinExplicar = Math.max(sinExplicar, hueco + dudas[m.dudas]);
  }
  let saldo = e.saldo - azar() * e.margen + cobro * e.diarias - total + falta;
  let sobra = 0;
  for (const t of e.topes) {
    sobra = Math.max(sobra, t.saldo + cobro * t.diarias - gastado(t) + falta);
    saldo = Math.min(saldo, t.despues + cobro * t.diariasDespues - (total - gastado(t)));
  }
  return { saldo, peso: Math.exp(-(sinExplicar + sobra) / EXTRA) };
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
  abiertas: Abiertas;
  propio: { equipoId: string; saldo: number } | null;
  /** Parte de las recompensas que se ha visto cobrar al equipo propio. */
  cobroVisto?: number | null;
}): { equipos: Record<string, Probable>; /** El propio sin mirar su saldo real: la prueba. */ aCiegas: Probable | null } {
  const azar = crearAzar(20260804);
  const dudosas = p.evidencias.reduce((n, e) => n + e.dudas.length, 0);
  /** Si de cada traspaso con la cláusula abierta fue oferta esa parte, qué parte de las dudosas lo fue. */
  const ofertasEntreDudosas = (parte: number) => Math.min(0.999, (parte * p.abiertas.total) / Math.max(1, dudosas));
  const haciaCero = p.abiertas.podian - p.abiertas.ofertas + SUPUESTAS;
  const fueSubida = 1 - ofertasEntreDudosas((p.abiertas.ofertas + 1) / (p.abiertas.ofertas + 1 + haciaCero));
  const parecidos = new Map<Oculta, number[]>(
    p.evidencias.flatMap((e) => e.ocultas).map((o) => {
      // A quien nadie protegió se lo llevan antes: quien aguantó días sin que se lo llevaran
      // solo se parece a otros que aguantaron tanto.
      const distancia = (n: Nivel) => Math.abs(Math.log(n.valor / o.valor)) + PESO_DIAS * Math.max(0, Math.log((o.dias + 1) / (n.dias + 1))) + (n.equipoId === o.equipoId ? 0 : PESO_DUENO);
      const costes = p.niveles
        .sort((a, b) => distancia(a) - distancia(b))
        .slice(0, PARECIDOS)
        .flatMap((n) => Array<number>(n.vendido ? PESO_VENDIDO : 1).fill(((n.dudoso ? fueSubida : 1) * n.coste * o.valor) / n.valor));
      // Unos pocos casos supuestos, por si la liga aún no ha enseñado ninguno.
      return [o, [0, 0, 0.1 * o.valor, ...costes]] as [Oculta, number[]];
    })
  );
  /** Más cerca de 1 cuanto mayor es `n`: la media es n / (n + 1). */
  const cercaDeUno = (n: number) => Math.min(0.999, azar() ** (1 / n));
  /** Suma de `n` esperas: con dos se sortea una proporción a partir de los casos vistos. */
  const esperas = (n: number) => {
    let suma = 0;
    for (let i = 0; i < n; i++) suma -= Math.log(1 - azar());
    return suma;
  };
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
    const si = esperas(p.abiertas.ofertas + 1);
    const parte = si / (si + esperas(haciaCero));
    const liga = { subidas: 1 - Math.max(0.001, ofertasEntreDudosas(parte)), ocultas: Math.exp(CENTRO + ANCHO * campana(azar)), cobro: cercaDeUno(4) };
    let peso = 1;
    if (mio) {
      const visto = p.cobroVisto;
      const cobro = visto == null ? cobroDe(mio, liga, cercaDeUno(3)) : Math.min(1, Math.max(0, visto + 0.1 * (azar() - 0.5)));
      const h = contar(mio, liga, cobro, parecidos, azar);
      propias.push({ ...h, cobro });
      // Con colas anchas: un fallo grande resta crédito, pero no manda él solo.
      const z = (h.saldo - p.propio!.saldo) / RUIDO;
      peso = h.peso * (1 + (z * z) / 3) ** -2;
    }
    for (const e of conPistas) peso *= contar(e, liga, cobroDe(e, liga, azar()), parecidos, azar).peso ** PISTA;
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
        return { ...contar(e, liga, cobro, parecidos, azar), cobro };
      })
    );
  }
  return { equipos, aCiegas: propias.length ? resumir(propias) : null };
}
