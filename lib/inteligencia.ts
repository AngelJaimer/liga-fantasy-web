import type { DatosLiga, JugadorLiga } from "../worker/src/laliga";
import { MAX_BLINDAJES, blindajesLibres, enPeligro, esRapido, nivelDeRiesgo, planBlindaje, riesgoDeRobo, robableEn, type EnPeligro, type NivelDeRobo } from "./blindajes.ts";
import { ESTILOS, comparar, type Balance, type Estilo } from "./estilos.ts";
import { diaMes as diaCorto, fechaHora } from "./formato.ts";
import { quienPuedePagar } from "./pagadores.ts";
import {
  GANANCIA_MINIMA,
  NO_JUEGA,
  abreEn, alVender as cobroDe,
  evaluarMercado,
  evaluarRobo, riesgoDePerder, type Riesgo,
  margen, maximoEn14,
  soloSeguros, textoRestante, valorDentroDe,
  type Proyecciones,
} from "./robos.ts";
import { puntosSiTitular } from "./puntos.ts";
import { adelantadosDe, proximoPartido, rendimientoDe, type Adelantado } from "./rendimiento.ts";
import { mejorOferta, proximaRenovacion, ultimaRenovacion, umbralOferta, ventasPara, type Vendible, type Venta } from "./ventas.ts";

/** Probabilidad de ser titular en el próximo partido (0-1), según las alineaciones probables. */
export type Alineaciones = { actualizadoEn: string; jugadores: Record<string, number> };

/** Por club: probabilidad de cada jugador de ser titular en la jornada que se leyó. */
export type FicheroAlineaciones = {
  actualizadoEn: string;
  clubes: Record<
    string,
    {
      en?: string;
      jornada: number;
      jugadores: Record<string, number>;
      /** Jugador de LaLiga → su id en futbolfantasy. */
      ids?: Record<string, string>;
      /** El nombre del club en la dirección de su página. */
      ruta?: string;
    }
  >;
};

/** Solo las del próximo partido de cada club: recién jugado, la página aún enseña el once de ese día. */
export function alineacionesDe(
  f: FicheroAlineaciones | null,
  partidos: Partidos | null,
  ahora: number
): Alineaciones | null {
  if (!f || !partidos) return null;
  const vigentes = Object.entries(f.clubes).filter(
    ([id, c]) => partidos.clubes[id]?.proximos.find((p) => Date.parse(p.fecha) > ahora)?.jornada === c.jornada
  );
  return { actualizadoEn: f.actualizadoEn, jugadores: Object.assign({}, ...vigentes.map(([, c]) => c.jugadores)) };
}

export type Partido = {
  jornada: number;
  fecha: string;
  rival: string;
  casa: boolean;
  /** Más de 1 = favorable para porteros y defensas / para los demás. */
  defensa: number;
  ataque: number;
  /** Probabilidad de que su club gane y de que empate. */
  gana?: number;
  empata?: number;
};

export type Partidos = {
  actualizadoEn: string;
  /** Comienzo de cada jornada. */
  inicios?: Record<string, string>;
  /** Nombre y puntos por jornada de cada jugador, entrenadores incluidos. */
  historial?: Record<string, { nombre: string; puntos: (number | null)[]; /** Sin ellos los entrenadores y a quien no se le pudo leer. */ minutos?: (number | null)[] }>;
  /** Puntos que hace de media un titular de cada posición. */
  titulares?: Record<string, number>;
  clubes: Record<string, { nombre: string; proximos: Partido[] }>;
  jugadores: Record<
    string,
    {
      club: string;
      estado: string | null;
      media: number | null;
      ultimos5: number | null;
      jugados5: number;
      /** Falta en los datos publicados antes de contarlas, o si no se pudo leer. */
      amarillas?: number;
    }
  >;
};

export type Dificultad = "favorable" | "normal" | "difícil";

export type Contexto = {
  proximo: Partido | null;
  dificultad: Dificultad | null;
  /** Puntos esperados en el próximo partido, si es titular. */
  puntos: number | null;
  media: number | null;
  ultimos5: number | null;
  jugados5: number | null;
  estado: string | null;
  /** Probabilidad de ser titular en el próximo partido (0-1). */
  titular: number | null;
};

export type Consejo = {
  id: string;
  nombre: string;
  posicion: string | null;
  club: string | null;
  /** Lo que hay que hacer, en una frase. */
  accion: string;
  motivos: string[];
  datos: [string, number | null][];
  contexto: Contexto;
  /** Solo en las ventas: lo que se arriesga al no vender. */
  riesgo?: Riesgo[];
  /** El mejor partido adelantado, si puntuó bien. */
  adelantado?: Adelantado;
};

/** Un jugador tuyo que sale de su bloqueo en los próximos días. */
export type Desbloqueo = {
  id: string;
  nombre: string;
  robable: number;
  clausula: number;
  plan: "blindar" | "subir" | "nada";
  /** De que se lo lleven, sea o no negocio; null si no se sabe. */
  riesgo: NivelDeRobo | null;
};

/** Vender a unos para poder pagar a otro, o para salir del negativo. */
export type Plan = {
  /** null = solo volver a cero. */
  robo: { id: string; nombre: string; equipo: string; club: string | null; posicion: string | null; precio: number; abre: number; meta: number; avisos: string[] } | null;
  venta: Venta;
  /** Lo que se gana de más frente a no hacerlo. */
  gana: number;
};

export type Inteligencia = {
  planes: Plan[];
  /** Lo que daría endeudarse frente a lo que se arriesga; null si no se sabe el saldo. */
  balance: Balance | null;
  /** Si hay que salir del negativo: cuándo empieza la jornada y la última oferta de LaLiga antes. */
  limite: { jornada: number; ultimaOferta: number | null } | null;
  /** Los que más se perderían, hasta donde llegan los blindajes de la jornada. */
  blindar: Consejo[];
  desbloqueos: Desbloqueo[];
  /** En peligro antes de que vuelvan los blindajes, y sin uno para ellos. */
  sinBlindaje: string[];
  /** null si no se sabe. */
  blindajesLibres: number | null;
  /** Vacío en negativo: no se puede subir ninguna. */
  clausulas: Consejo[];
  /** Las que convendría subir en cuanto se vuelva a cero. */
  clausulasEnEspera: string[];
  vender: Consejo[];
  pujar: Consejo[];
  /** Los que también se recomendarían si llegara el dinero, los que más ganarían primero. */
  sinDinero: { id: string; nombre: string; minimo: number }[];
  /** Lo que queda para pujar con este estilo, descontadas las pujas pendientes; null si no se sabe. */
  paraPujar: number | null;
  /** En venta por otro mánager y con la cláusula rentable a 7 días. */
  robar: Consejo[];
  fichar: Consejo[];
  /** A tu alcance y con muchos puntos ya hechos en una jornada futura. Salen aquí y no en las otras listas. */
  asegurados: Consejo[];
  /** Lesionados, sancionados y dudas de tu plantilla. */
  bajas: Consejo[];
};

const DIA_MS = 86_400_000;
/** Antes de eso, el valor y el saldo aún pueden cambiar mucho. */
const AVISO_CLAUSULA_MS = DIA_MS;
const DIAS_FICHAR = 7;
const DIAS_AGENDA = 7;
const MAX_PLANES = 3;
const MAX_SIN_DINERO = 3;
/** Vender hoy por alguien que se abre más tarde es arriesgado: su dueño puede subirle antes la cláusula. */
const PLAN_ABRE_MS = 3_600_000;
/**
 * Ofertas de LaLiga con las que se cuenta si se espera: una al día. Con 7 se saca más que con 3
 * o 5, sobre todo de los que suben, y con 14 ya no se nota (probado en tres periodos posteriores
 * a los datos con los que se ajustó).
 */
const OFERTAS_POR_VER = 7;
/** Lo que se suele pagar de más para ganar una puja: 4,3 % en Forbes. */
const SOBREPRECIO = 0.05;
/** Por menos, subir la cláusula no echa atrás a nadie. */
const SUBIDA_MINIMA = 100_000;
const TITULAR_SEGURO = 0.8;
const TITULAR_DUDOSO = 0.4;
const MAX_POR_LISTA = 8;
/** Caída esperada a 14 días a partir de la cual compensa vender. */
const CAIDA = -0.05;
const BAJON = 1.5;
/** Puntos en un partido adelantado para que compense ficharlo por ellos: la media es 3. */
const PUNTOS_ASEGURADOS = 8;

export const millones = (n: number) =>
  `${(n / 1e6).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;
const decimal = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 });
const diaMes = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
const porciento = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;

export function contextoDe(
  id: string,
  posicion: string | null,
  estado: string | null,
  p: Partidos | null,
  ahora: number
): Omit<Contexto, "titular"> {
  const j = p?.jugadores[id];
  const proximo =
    (j && p?.clubes[j.club]?.proximos.find((x) => Date.parse(x.fecha) > ahora)) || null;
  const favor =
    proximo && (posicion === "Portero" || posicion === "Defensa" ? proximo.defensa : proximo.ataque);
  const puntos = proximo && j?.media != null ? puntosSiTitular(id, posicion, p, proximo) : null;
  return {
    proximo,
    dificultad: favor === null ? null : favor >= 1.1 ? "favorable" : favor < 0.9 ? "difícil" : "normal",
    puntos,
    media: j?.media ?? null,
    ultimos5: j?.ultimos5 ?? null,
    jugados5: j?.jugados5 ?? null,
    estado: j?.estado ?? estado,
  };
}

function motivosRendimiento(c: Contexto) {
  const buenos: string[] = [];
  const malos: string[] = [];
  if (c.media !== null && c.ultimos5 !== null) {
    const texto = `${decimal(c.ultimos5)} puntos de media en las últimas 5 jornadas (temporada: ${decimal(c.media)})`;
    if (c.ultimos5 >= c.media + BAJON) buenos.push(`En racha: ${texto}`);
    if (c.ultimos5 <= c.media - BAJON) malos.push(`En mala racha: ${texto}`);
  }
  if (c.jugados5 !== null && c.jugados5 <= 2) malos.push(`Solo ha puntuado en ${c.jugados5} de las últimas 5 jornadas`);
  if (c.titular !== null && c.titular >= TITULAR_SEGURO) buenos.push(`Titular probable: ${porciento(c.titular)}`);
  if (c.titular !== null && c.titular < TITULAR_DUDOSO) malos.push(`Lo más probable es que no sea titular: ${porciento(c.titular)}`);
  if (c.dificultad === "favorable") buenos.push("Próximo partido favorable");
  if (c.dificultad === "difícil") malos.push("Próximo partido difícil");
  return { buenos, malos };
}

export function analizar(
  datos: DatosLiga,
  miEquipo: string,
  disponible: number | null,
  proyecciones: Proyecciones | null,
  partidos: Partidos | null,
  ahora: number,
  /** Lo que se puede deber al pujar; las cláusulas, en cambio, se pagan al contado. */
  deudaMaxima = 0,
  alineaciones: Alineaciones | null = null,
  elegido: Estilo = "equilibrado"
): Inteligencia {
  const proy = proyecciones && soloSeguros(proyecciones);
  const estilo = ESTILOS[elegido];
  const ctx = (j: { id: string; posicion: string | null; estado?: string | null }): Contexto => ({
    ...contextoDe(j.id, j.posicion, j.estado ?? null, partidos, ahora),
    titular: alineaciones?.jugadores[j.id] ?? null,
  });
  const base = (j: { id: string; nombre: string; posicion: string | null; club: string | null }) => ({
    id: j.id,
    nombre: j.nombre,
    posicion: j.posicion,
    club: j.club,
  });
  /** El mejor de sus partidos adelantados, si vale la pena. */
  const seguroDe = (id: string) =>
    adelantadosDe(id, partidos, ahora).filter((a) => a.puntos >= PUNTOS_ASEGURADOS).sort((a, b) => b.puntos - a.puntos)[0];
  const textoSeguro = (a: Adelantado) => `ya tiene ${a.puntos} puntos en la jornada ${a.jornada}${a.fecha ? `, hacia el ${diaMes(a.fecha)}` : ""}`;
  const llega = (precio: number) => disponible === null || precio <= disponible;
  // En negativo solo se puede pujar por los que vende LaLiga: ni robar ni subir cláusulas.
  const saldo = datos.miEquipo?.id === miEquipo ? datos.miEquipo.saldo : disponible;
  const enNegativo = saldo !== null && saldo < 0;
  const misPujas = new Map((datos.miEquipo?.id === miEquipo ? datos.miEquipo.pujas ?? [] : []).map((p) => [p.jugadorId, p.importe]));
  const nombreEquipo = (id: string) => datos.equipos.find((e) => e.id === id)?.nombre ?? id;
  const enMercado = new Set(datos.mercado?.map((m) => m.id));
  const mios = datos.jugadores.filter((j) => j.equipoId === miEquipo);
  const idsMios = new Set(mios.map((j) => j.id));

  // Los blindajes son gratis y valen en negativo: primero van a quien más se perdería de aquí a
  // que vuelvan, y subir la cláusula queda para el resto.
  const libres = blindajesLibres(datos, miEquipo);
  const horas = datos.blindajes?.horas ?? 24;
  const cierra = datos.semana?.cierra ? Date.parse(datos.semana.cierra) : 0;
  const vuelven = cierra > ahora ? cierra : ahora + DIAS_AGENDA * DIA_MS;
  const conPeligro = enPeligro(datos, miEquipo, proy, ahora, estilo.protege).filter((e) => e.desde < vuelven);
  const cupo = libres ?? MAX_BLINDAJES;
  /** Hasta dónde convendría subirla; null si es por tan poco que no cambia nada. */
  const objetivoDe = (j: JugadorLiga): number | null => {
    const objetivo = maximoEn14(j, proy!, 0.75);
    return objetivo !== null && objetivo - (j.clausula ?? 0) >= SUBIDA_MINIMA ? objetivo : null;
  };
  /** Tuyo, abierto o a punto de abrirse, que a un rival le puede salir rentable y se puede permitir. */
  const expuesto = (j: JugadorLiga): boolean => {
    const robo = evaluarRobo(j, proy);
    const p14 = robo?.proyeccion?.[14];
    // Si baja de valor, que un rival pague la cláusula es buena noticia.
    if (!robo || p14 == null || p14 < j.valor || (robo.prob14 ?? 0) < estilo.protege || abreEn(j, ahora) > ahora + AVISO_CLAUSULA_MS || objetivoDe(j) === null) return false;
    // Y si a nadie le llega el dinero, no hay de qué protegerse.
    const pagadores = quienPuedePagar(datos.saldos, robo.clausula, miEquipo);
    return !pagadores || pagadores.seguro.length + pagadores.quiza.length > 0;
  };
  // En negativo no se puede subir la cláusula: si sobra un blindaje, también vale para un riesgo menor.
  const deSobra: EnPeligro[] = enNegativo
    ? mios
        .filter((j) => expuesto(j) && !conPeligro.some((e) => e.robo.jugador.id === j.id))
        .flatMap((j) => {
          const robo = evaluarRobo(j, proy, ahora);
          return robo?.proyeccion
            ? [{ robo, desde: robableEn(j, datos.semana, ahora), perdida: margen(robo)!, pagadores: quienPuedePagar(datos.saldos, robo.pagaras, miEquipo) }]
            : [];
        })
        .filter((e) => e.desde < vuelven)
        .sort((a, b) => b.perdida - a.perdida)
        .slice(0, Math.max(0, cupo - conPeligro.length))
    : [];
  const paraBlindar = [...conPeligro.slice(0, cupo), ...deSobra];
  const idsBlindar = new Set(paraBlindar.map((e) => e.robo.jugador.id));
  const inicios = [datos.semana?.empieza, ...Object.values(partidos?.inicios ?? {})].map((x) => Date.parse(x ?? "")).filter((t) => t > ahora);
  const proximaJornada = inicios.length ? Math.min(...inicios) : null;
  const pueden = (p: EnPeligro["pagadores"]) => [
    ...(p?.seguro.length ? [`Les llega el dinero: ${p.seguro.map(nombreEquipo).join(", ")}`] : []),
    ...(p?.quiza.length ? [`Quizá les llegue: ${p.quiza.map(nombreEquipo).join(", ")}`] : []),
    ...[...(p?.seguro ?? []), ...(p?.quiza ?? [])].flatMap((id) => {
      const r = datos.rapidez?.[id];
      return r && esRapido(r) ? [`Ojo con ${nombreEquipo(id)}: ${r.enHora} de sus ${r.robos} robos fueron en la primera hora`] : [];
    }),
  ];
  const blindar = paraBlindar
    .filter((e) => e.desde <= ahora + AVISO_CLAUSULA_MS)
    .map((e): Consejo => {
      const { robo, desde, pagadores } = e;
      const j = robo.jugador;
      const plan = planBlindaje(j, datos.semana, proximaJornada, horas, ahora);
      const objetivo = maximoEn14(j, proy!, 0.75);
      return {
        ...base(j),
        accion: !desde
          ? "Blíndalo ya"
          : plan.antes
            ? `Blíndalo justo antes de que empiece la jornada: ${fechaHora(desde)}`
            : `Blíndalo en cuanto se abra: ${fechaHora(desde)}`,
        motivos: [
          plan.hastaJornada
            ? `Dura ${horas} h y enlaza con el cierre de cláusulas: protegido hasta que empiece la jornada, ${fechaHora(plan.protegidoHasta)}`
            : `Dura ${horas} h, hasta ${fechaHora(plan.protegidoHasta)}`,
          ...(plan.esperar ? [`Si lo pones ${fechaHora(plan.esperar)}, lo protege hasta la jornada, pero hasta entonces te lo pueden quitar`] : []),
          enNegativo
            ? "Es gratis, y en negativo no puedes subir la cláusula"
            : objetivo && objetivo > robo.pagaras
              ? `Es gratis; subir la cláusula a unos ${millones(objetivo)} te costaría ${millones((objetivo - robo.pagaras) / 2)}`
              : "Es gratis",
          ...(deSobra.includes(e)
            ? ["Menos urgente: te sobra un blindaje esta jornada", `Un rival recuperaría la cláusula en 14 días con un ${porciento(evaluarRobo(j, proy)!.prob14!)} de probabilidad`]
            : [`Un rival ganaría unos ${millones(e.perdida)} con él en 14 días`]),
          ...pueden(pagadores),
        ],
        datos: [[desde ? "Cláusula al abrirse" : "Cláusula", robo.pagaras], ["Valor hoy", j.valor], ["Proyección 14 d", robo.proyeccion![14]]],
        contexto: ctx(j),
      };
    });
  const desbloqueos = mios
    .filter((j) => j.clausula && abreEn(j, ahora) > 0 && abreEn(j, ahora) <= Math.max(vuelven, ahora + DIAS_AGENDA * DIA_MS))
    .map((j): Desbloqueo => {
      const p = riesgoDeRobo(j, evaluarRobo(j, proyecciones)?.cambioDiario ?? null, (rendimientoDe(j.id, partidos, null, ahora)?.ultimas ?? []).map((u) => u.puntos));
      return {
        id: j.id,
        nombre: j.nombre,
        robable: robableEn(j, datos.semana, ahora),
        clausula: evaluarRobo(j, proy, ahora)?.pagaras ?? j.clausula!,
        plan: idsBlindar.has(j.id) ? "blindar" : conPeligro.some((e) => e.robo.jugador.id === j.id) ? "subir" : "nada",
        riesgo: p === null ? null : nivelDeRiesgo(p),
      };
    })
    .sort((a, b) => a.robable - b.robable);

  const clausulas: (Consejo & { orden: number })[] = [];
  const clausulasEnEspera: string[] = [];
  const renueva = proximaRenovacion(datos.mercado, ahora);
  const ultimaOferta = renueva && proximaJornada ? ultimaRenovacion(renueva, proximaJornada) : null;
  // En negativo hay que vender antes de la jornada: cada día queda una oferta menos.
  const ofertasPorVer = !enNegativo || !renueva || !proximaJornada
    ? OFERTAS_POR_VER
    : ultimaOferta ? Math.min(OFERTAS_POR_VER, Math.round((ultimaOferta - renueva) / DIA_MS) + 1) : 0;
  const vender: (Consejo & { orden: number })[] = [];
  const plantilla: Vendible[] = [];
  const bajas: Consejo[] = [];

  for (const j of mios) {
    const contexto = ctx(j);
    const robo = evaluarRobo(j, proy);
    const p14 = robo?.proyeccion?.[14] ?? null;
    const cambio = p14 === null ? null : p14 / j.valor - 1;
    const abre = abreEn(j, ahora);

    if (robo && !idsBlindar.has(j.id) && expuesto(j)) {
      const objetivo = objetivoDe(j)!;
      if (enNegativo) clausulasEnEspera.push(j.nombre);
      else {
        const coste = (objetivo - robo.clausula) / 2;
        clausulas.push({
          ...base(j),
          accion: `Sube la cláusula a unos ${millones(objetivo)}: te cuesta ${millones(coste)}`,
          motivos: [
            abre ? `Se desbloquea en ${textoRestante(abre - ahora)}` : "Ya la puede pagar cualquiera",
            `Un rival la recuperaría en 14 días con un ${porciento(robo.prob14!)} de probabilidad`,
            ...pueden(quienPuedePagar(datos.saldos, robo.clausula, miEquipo)),
            ...(paraBlindar.length
              ? [`Los blindajes hacen más falta para ${paraBlindar.map((e) => e.robo.jugador.nombre).join(" y ")}`]
              : libres === 0 ? ["No te quedan blindajes esta jornada"] : []),
            ...(llega(coste) ? [] : ["Ahora mismo no te llega el saldo"]),
          ],
          datos: [["Cláusula", robo.clausula], ["Valor hoy", j.valor], ["Proyección 14 d", p14]],
          contexto,
          orden: abre,
        });
      }
    }

    // La cláusula que sigue al valor también baja con él; con la subida mínima se queda donde está.
    const baja7 = riesgoDePerder(j, proy).find((r) => r.dias === 7);
    const conviene = j.clausula && j.clausula === j.valor && baja7 && baja7.prob >= 0.5;
    if (conviene && enNegativo) clausulasEnEspera.push(j.nombre);
    else if (conviene) {
      clausulas.push({
        ...base(j),
        accion: "Sube la cláusula lo mínimo: te cuesta 1 €",
        motivos: [
          "Ahora es igual que su valor y baja con él; si la subes 1 €, ya no baja",
          `Probabilidad de que valga menos en 7 días: ${porciento(baja7.prob)}`,
          "Hazlo antes de medianoche: los valores cambian sobre las 00:30",
        ],
        datos: [["Cláusula", j.clausula], ["Valor hoy", j.valor], ["Proyección 7 d", robo?.proyeccion?.[7] ?? null]],
        contexto,
        orden: -1,
      });
    }

    const ofertas = datos.miEquipo?.id === miEquipo ? (datos.miEquipo.ofertas ?? []).filter((o) => o.jugadorId === j.id) : [];
    const deLaLiga = mejorOferta(ofertas, true);
    const deManager = mejorOferta(ofertas, false);
    const oferta = deManager && deManager.importe >= (deLaLiga?.importe ?? 0) ? deManager : deLaLiga;
    plantilla.push({ jugador: j, cobro: Math.max(j.valor * estilo.cobro, oferta?.importe ?? 0), coste: (p14 ?? j.valor) - j.valor, puntos: contexto.puntos });

    // Con el mercado sin leer no se sabe quién está ya puesto a la venta.
    if (datos.mercado && (!enMercado.has(j.id) || oferta)) {
      const { malos, buenos } = motivosRendimiento(contexto);
      const cae = cambio !== null && cambio <= CAIDA;
      const fuera = contexto.estado === "out_of_league";
      // Rendir mal no basta si el valor sigue subiendo: mejor vender más tarde.
      const rindeMal = malos.length >= 2 && (cambio === null || cambio < 0);
      const p7 = robo?.proyeccion?.[7] ?? null;
      const alDia = p7 === null ? 0 : (p7 / j.valor) ** (1 / 7) - 1;
      // Lo que tuerce una subida es no jugar, no el rival ni un mal partido: si apunta a suplente, mejor antes.
      const partido = contexto.proximo ? Date.parse(contexto.proximo.fecha) : null;
      const dudoso = contexto.titular !== null && contexto.titular < TITULAR_DUDOSO;
      const ultima = renueva && partido && dudoso ? ultimaRenovacion(renueva, partido) : null;
      const antesDeJugar = ultima ? Math.round((ultima - renueva!) / DIA_MS) + 1 : dudoso && partido && renueva ? 1 : Infinity;
      const porVer = Math.min(ofertasPorVer, antesDeJugar);
      const minimo = j.valor * umbralOferta(porVer, alDia);
      const buena = !!oferta && oferta.importe >= minimo;
      // Una oferta que paga más de lo que se espera que valga en 14 días interesa aunque rinda bien.
      if (fuera || cae || rindeMal || (buena && p14 !== null && oferta.importe > p14)) {
        const quien = oferta?.de ? `de ${nombreEquipo(oferta.de)}` : "de LaLiga";
        vender.push({
          ...base(j),
          accion: !oferta
            ? "Ponlo en el mercado"
            : buena
              ? `Acepta la oferta ${quien}: ${millones(oferta.importe)}`
              : `Espera a otra oferta: la ${quien} es de ${millones(oferta.importe)}`,
          motivos: [
            ...(oferta
              ? [
                  `Es un ${decimal(Math.abs(oferta.importe / j.valor - 1) * 100)}% ${oferta.importe >= j.valor ? "más" : "menos"} de lo que vale`,
                  ...(buena
                    ? [porVer === 0
                        ? "Es la última antes de la jornada"
                        : `Esperando ${porVer === 1 ? "a la siguiente" : `hasta ${porVer} días`} sacarías de media unos ${millones(minimo)}`]
                    : [`LaLiga hace otra cada día, entre un 10% menos y un 10% más de su valor${renueva ? ` (la próxima, ${fechaHora(renueva)})` : ""}: acepta desde ${millones(minimo)}`]),
                ]
              : []),
            ...(porVer < ofertasPorVer ? ["Mejor venderlo antes de su partido: a los que suben y no juegan se les suele torcer el precio"] : []),
            ...(fuera ? ["Ya no juega en LaLiga"] : []),
            ...(cae ? [`Se espera que pierda ${millones(j.valor - p14!)} (${porciento(cambio)}) en 14 días`] : []),
            ...malos,
            ...buenos.map((b) => `En contra de vender: ${b.charAt(0).toLowerCase()}${b.slice(1)}`),
            ...(seguroDe(j.id) ? [`En contra de vender: ${textoSeguro(seguroDe(j.id))}`] : []),
          ],
          datos: [["Valor hoy", j.valor], ["Proyección 14 d", p14]],
          contexto,
          riesgo: riesgoDePerder(j, proy),
          orden: fuera || (oferta && buena) ? -Infinity : (p14 ?? j.valor) - j.valor,
        });
      }
    }

    if (contexto.estado && contexto.estado !== "ok" && contexto.estado !== "out_of_league") {
      bajas.push({ ...base(j), accion: "", motivos: [], datos: [["Valor hoy", j.valor]], contexto });
    }
  }

  const avisoDueno = (id: string) => {
    const n = blindajesLibres(datos, id);
    if (n === null) return [];
    return [n === 0
      ? `A ${nombreEquipo(id)} no le quedan blindajes esta jornada`
      : `A ${nombreEquipo(id)} le ${n === 1 ? "queda 1 blindaje" : `quedan ${n} blindajes`}: puede protegerlo en cualquier momento`];
  };

  // Lo comprado con deuda hay que venderlo antes de la jornada: sin otra ronda de ofertas, no da tiempo.
  const hayTiempo = !renueva || !proximaJornada || (ultimaOferta !== null && ultimaOferta > renueva);
  const venderEn = ultimaOferta ?? ahora + 14 * DIA_MS;
  const once = new Set([...plantilla].sort((a, b) => (b.puntos ?? 0) - (a.puntos ?? 0)).slice(0, 11));
  const suplentes = plantilla.reduce((n, v) => n + (once.has(v) ? 0 : v.cobro), 0);
  const deuda = !hayTiempo || estilo.deuda === "nada" ? 0 : estilo.deuda === "toda" ? deudaMaxima : Math.min(deudaMaxima, suplentes);
  const compras: { precio: number; meta: number }[] = [];

  const pujar: (Consejo & { orden: number })[] = [];
  const sinDinero: (Inteligencia["sinDinero"][number] & { gana: number })[] = [];
  const robar: (Consejo & { orden: number })[] = [];
  const candidatos: { j: JugadorLiga | NonNullable<DatosLiga["mercado"]>[number]; precio: number; via: string; p14: number | null }[] = [];
  // Sin fecha de partido, como si jugara en una semana.
  const juegaEn = (id: string) => proximoPartido(id, partidos, ahora)?.fecha ?? ahora + 7 * DIA_MS;
  // Lo que el agresivo compra con deuda lo vende antes de la jornada: ahí no valen 14 días.
  const conDeuda = elegido === "agresivo"
    ? new Map(evaluarMercado(datos.mercado ?? [], proy, ahora, "partido", (id) => Math.min(juegaEn(id), proximaJornada ?? Infinity)).map((o) => [o.jugador.id, o]))
    : null;
  for (const o of evaluarMercado(datos.mercado ?? [], proy, ahora, estilo.plazo, juegaEn)) {
    const j = o.jugador;
    // Un mánager casi nunca acepta una oferta: a los suyos solo se llega por la cláusula.
    if (idsMios.has(j.id) || j.deManager) continue;
    const contexto = ctx(j);
    // La puja mínima es el valor, aunque el precio de salida sea menor.
    const minimo = Math.max(j.precio ?? 0, j.valor);
    // Si ya ha pujado por él, ese dinero también cuenta: se cambia una puja por otra.
    const mia = misPujas.get(j.id) ?? 0;
    const tengo = disponible === null ? null : disponible + mia;
    const paraPujar = tengo === null ? null : Math.max(mia, tengo + deuda);
    const noLlega = paraPujar !== null && minimo > paraPujar;
    const alVender = o.proyeccion ? valorDentroDe((venderEn - ahora) / DIA_MS, j.valor, o.proyeccion) : null;
    if (!mia && alVender !== null && !NO_JUEGA.includes(contexto.estado ?? "")) compras.push({ precio: minimo * (1 + SOBREPRECIO), meta: alVender });
    if (NO_JUEGA.includes(contexto.estado ?? "")) continue;
    const p14 = o.proyeccion?.[14] ?? null;
    const seguro = elegido !== "prudente" || contexto.dificultad !== "difícil";
    let { puja, venta } = o;
    let hastaFecha = estilo.plazo === "partido";
    const corta = conDeuda?.get(j.id);
    if (corta && puja !== null && tengo !== null && puja > tengo) {
      // Se llega con el saldo a más de lo que compensa endeudándose: se queda ahí.
      if (tengo >= minimo && tengo > (corta.puja ?? 0)) puja = tengo;
      else {
        ({ puja, venta } = corta);
        hastaFecha = true;
      }
    }
    if (puja && puja > minimo && venta && venta.valor > minimo && seguro && (contexto.titular ?? 1) >= estilo.titular) {
      if (noLlega) {
        sinDinero.push({ id: j.id, nombre: j.nombre, minimo, gana: venta.valor - minimo });
        continue;
      }
      const { buenos, malos } = motivosRendimiento(contexto);
      const tope = paraPujar === null ? puja : Math.min(puja, paraPujar);
      const conSaldo = tengo === null || tope <= tengo;
      const plazo = hastaFecha ? `el ${diaCorto(venta.en)}` : `en ${estilo.plazo} días`;
      pujar.push({
        ...base(j),
        accion: !mia
          ? `Puja, sin pasar de ${millones(tope)}${tope === puja ? ` (vendiendo ${plazo})` : ""}`
          : `Ya has pujado ${millones(mia)}: ${tope > mia ? `puedes subir hasta ${millones(tope)}` : tope < mia ? `es más de lo que compensa, ${millones(tope)}` : puja > mia ? "compensa, pero no te llega para subirla" : "no la subas más"}`,
        motivos: [
          `Se espera que gane ${millones(venta.valor - minimo)} ${hastaFecha ? `hasta el ${diaMes(venta.en)}` : plazo}`,
          ...(elegido === "agresivo" && !conSaldo
            ? [`Con deuda: véndelo con la oferta del ${fechaHora(venta.en)}, cuando valdría unos ${millones(venta.valor)}`]
            : []),
          ...buenos,
          ...malos.map((m) => `Ojo: ${m.charAt(0).toLowerCase()}${m.slice(1)}`),
          ...(conSaldo ? [] : [
            "Ojo: puede dejarte en negativo, y así no puntúas si no vendes antes de la jornada",
            ...(conPeligro.length > cupo
              ? [`Ojo: en negativo solo puedes proteger con blindajes, y no llegan para ${conPeligro.slice(cupo).map((e) => e.robo.jugador.nombre).join(", ")}`]
              : []),
          ]),
        ],
        datos: [["Puja mínima", minimo], ["Valor hoy", j.valor], [`Valor ${plazo}`, venta.valor]],
        contexto,
        orden:
          elegido === "prudente" ? -(contexto.puntos ?? 0) * (contexto.titular ?? 0.7)
          : elegido === "agresivo" ? -venta.valor / minimo
          : -(venta.valor - minimo),
      });
    } else if (!noLlega) {
      candidatos.push({ j, precio: mia || minimo, via: mia ? "Ya has pujado" : "Puja en el mercado", p14 });
    }
  }
  for (const j of datos.jugadores) {
    if (idsMios.has(j.id) || !j.clausula) continue;
    const abre = abreEn(j, ahora);
    if (abre > ahora + DIAS_FICHAR * DIA_MS) continue;
    const robo = evaluarRobo(j, proy, ahora);
    const precio = robo?.pagaras ?? j.clausula;
    if (!llega(precio)) continue;
    const p14 = robo?.proyeccion?.[14] ?? null;
    const p7 = robo?.proyeccion?.[7] ?? null;
    const contexto = ctx(j);
    const juega = !NO_JUEGA.includes(contexto.estado ?? "");
    if (enMercado.has(j.id) && !abre && juega && p7 !== null && cobroDe(p7) > j.clausula) {
      const roi = cobroDe(p7) / j.clausula - 1;
      const cambio = robo?.cambioDiario ?? 0;
      const { buenos, malos } = motivosRendimiento(contexto);
      robar.push({
        ...base(j),
        accion: `Paga su cláusula: ${millones(j.clausula)}`,
        motivos: [
          `Vendiéndolo a LaLiga en 7 días ganarías unos ${millones(cobroDe(p7) - j.clausula)} (+${decimal(roi * 100)}%)`,
          `Su valor ${cambio >= 0 ? "subió" : "bajó"} un ${decimal(Math.abs(cambio) * 100)}% en el último cambio`,
          ...avisoDueno(j.equipoId),
          ...buenos,
          ...malos.map((m) => `Ojo: ${m.charAt(0).toLowerCase()}${m.slice(1)}`),
        ],
        datos: [["Cláusula", j.clausula], ["Valor hoy", j.valor], ["Proyección 7 d", p7]],
        contexto,
        orden: -roi,
      });
      continue;
    }
    candidatos.push({
      j,
      precio,
      via: abre ? "Paga su cláusula cuando se abra, esta semana" : "Paga su cláusula",
      p14,
    });
  }

  // Lo que no llega a pagarse con el saldo, vendiendo a los que menos se echarían de menos.
  const planes: Plan[] = [];
  if (disponible !== null) {
    // Las pujas pendientes no cuentan como deuda: puede que no se ganen.
    const cero = enNegativo ? ventasPara(-saldo, plantilla) : null;
    if (cero) planes.push({ robo: null, venta: cero, gana: 0 });
    const posibles = datos.jugadores.flatMap((j): Plan[] => {
      if (idsMios.has(j.id) || !j.clausula) return [];
      const abre = robableEn(j, datos.semana, ahora);
      const robo = evaluarRobo(j, proy, ahora);
      const contexto = ctx(j);
      if (!robo?.proyeccion || llega(robo.pagaras) || abre > ahora + PLAN_ABRE_MS || NO_JUEGA.includes(contexto.estado ?? "")) return [];
      const meta = cobroDe(robo.proyeccion[7]);
      const venta = meta > robo.pagaras ? ventasPara(robo.pagaras - disponible, plantilla) : null;
      if (!venta) return [];
      // Volver a cero hay que hacerlo igual: solo cuenta lo que cuestan las ventas de más.
      const gana = meta - robo.pagaras - Math.max(0, venta.coste - (cero?.coste ?? 0));
      return gana < robo.pagaras * GANANCIA_MINIMA ? [] : [{
        robo: {
          id: j.id, nombre: j.nombre, equipo: nombreEquipo(j.equipoId), club: j.club, posicion: j.posicion,
          precio: robo.pagaras, abre, meta,
          avisos: [
            ...(seguroDe(j.id) ? [textoSeguro(seguroDe(j.id)).replace(/^y/, "Y")] : []),
            "Otro puede adelantarse mientras vendes",
            ...avisoDueno(j.equipoId),
            ...motivosRendimiento(contexto).malos.map((m) => `Ojo: ${m.charAt(0).toLowerCase()}${m.slice(1)}`),
          ],
        },
        venta, gana,
      }];
    });
    planes.push(...posibles.sort((a, b) => b.gana - a.gana).slice(0, MAX_PLANES));
  }

  /** Contando con que quizá no juegue. */
  const esperados = (c: Contexto) => (c.puntos ?? 0) * (c.titular ?? 1);
  const puntosMios = mios.map((j) => ({ posicion: j.posicion, puntos: esperados(ctx(j)) }));
  const fichar = candidatos
    .flatMap(({ j, precio, via, p14 }): (Consejo & { orden: number })[] => {
      const contexto = ctx(j);
      const { puntos, media, ultimos5, jugados5 } = contexto;
      if (puntos === null || media === null || ultimos5 === null || (jugados5 ?? 0) < 3) return [];
      if (NO_JUEGA.includes(contexto.estado ?? "") || ultimos5 < media - BAJON || (contexto.titular ?? 1) < Math.max(TITULAR_DUDOSO, estilo.titular)) return [];
      if (elegido === "prudente" && contexto.dificultad === "difícil") return [];
      const rivales = puntosMios.filter((m) => m.posicion === j.posicion);
      const mejora = rivales.filter((m) => esperados(contexto) > m.puntos).length;
      // Solo interesa si mejoraría al menos a la mitad de los tuyos en su puesto; portero solo juega uno.
      if (rivales.length > 0 && mejora < (j.posicion === "Portero" ? rivales.length : rivales.length / 2)) return [];
      const { buenos, malos } = motivosRendimiento(contexto);
      return [
        {
          ...base(j),
          accion: `${via}: ${millones(precio)}`,
          motivos: [
            rivales.length > 0
              ? `Mejor que ${mejora} de tus ${rivales.length} en su puesto`
              : "No tienes a nadie en su puesto",
            ...buenos,
            ...malos.map((m) => `Ojo: ${m.charAt(0).toLowerCase()}${m.slice(1)}`),
            ...(p14 !== null && p14 < precio * (1 + CAIDA)
              ? [`Ojo: en 14 días se espera que valga ${millones(precio - p14)} menos de lo que pagas`]
              : []),
          ],
          datos: [["Coste", precio], ["Proyección 14 d", p14]],
          contexto,
          orden: -puntos * (contexto.titular ?? 0.7),
        },
      ];
    });

  // Esos puntos ya no se pueden torcer: cuentan aunque ahora esté lesionado o rinda mal.
  const yaPropuestos = [...pujar, ...robar, ...fichar];
  const asegurados = [
    ...yaPropuestos,
    ...candidatos
      .filter(({ j }) => ctx(j).estado !== "out_of_league" && !yaPropuestos.some((c) => c.id === j.id))
      .map(({ j, precio, via, p14 }) => ({
        ...base(j),
        accion: `${via}: ${millones(precio)}`,
        motivos: p14 !== null && p14 < precio * (1 + CAIDA) ? [`Ojo: en 14 días se espera que valga ${millones(precio - p14)} menos de lo que pagas`] : [],
        datos: [["Coste", precio], ["Proyección 14 d", p14]] as [string, number | null][],
        contexto: ctx(j),
        orden: 0,
      })),
  ].flatMap((c) => {
    const adelantado = seguroDe(c.id);
    if (!adelantado) return [];
    const t = textoSeguro(adelantado);
    return [{ ...c, adelantado, motivos: [`Y${t.slice(1)}. Cuentan si lo tienes alineado entonces`, ...c.motivos], orden: -adelantado.puntos }];
  });
  const sinAsegurados = <T extends { id: string }>(lista: T[]) => lista.filter((c) => !asegurados.some((a) => a.id === c.id));

  const recortar = (lista: (Consejo & { orden: number })[]): Consejo[] =>
    lista.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre)).slice(0, MAX_POR_LISTA);
  // Los que se abren antes de la jornada y se quedarían sin blindaje: en negativo no hay otra defensa.
  const hasta = proximaJornada ?? vuelven;
  const balance = disponible === null || !deudaMaxima ? null : comparar({
    datos, compras, hayTiempo,
    hueco: disponible + deudaMaxima,
    sinProteger: enPeligro(datos, miEquipo, proy, ahora).filter((e) => e.desde < hasta && !idsBlindar.has(e.robo.jugador.id)),
  });
  return {
    planes,
    balance,
    limite: enNegativo && proximaJornada ? { jornada: proximaJornada, ultimaOferta } : null,
    blindar,
    desbloqueos,
    sinBlindaje: conPeligro.slice(cupo).map((e) => e.robo.jugador.nombre),
    blindajesLibres: libres,
    clausulas: recortar(clausulas),
    clausulasEnEspera,
    vender: recortar(vender),
    asegurados: recortar(asegurados),
    pujar: recortar(sinAsegurados(pujar)),
    sinDinero: sinDinero.sort((a, b) => b.gana - a.gana).slice(0, MAX_SIN_DINERO).map(({ id, nombre, minimo }) => ({ id, nombre, minimo })),
    paraPujar: disponible === null ? null : Math.max(0, disponible + deuda),
    robar: recortar(sinAsegurados(robar)),
    fichar: recortar(sinAsegurados(fichar)),
    bajas,
  };
}
