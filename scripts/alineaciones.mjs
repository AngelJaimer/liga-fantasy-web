/**
 * Alineaciones probables de futbolfantasy.com: con qué probabilidad es titular cada jugador.
 *
 * Su robots.txt permite leerlo. Cada página trae el valor y los puntos de LaLiga Fantasy de
 * cada jugador, así que se emparejan por esas cifras y no solo por el nombre.
 */
export { leerPagina } from "../lib/onces.ts";

const HORA = 3_600_000;
const VALOR_COMUN = 1_000_000;

/** Nombre corto del club en futbolfantasy, por su identificador en la API de LaLiga. */
const RAROS = {
  "athletic-club": "athletic", "atletico-de-madrid": "atletico", "fc-barcelona": "barcelona", "real-betis": "betis",
  "rc-celta": "celta", "rc-deportivo": "deportivo", "elche-c-f": "elche", "rcd-espanyol": "espanyol",
  "getafe-cf": "getafe", "levante-ud": "levante", "malaga-cf": "malaga", "c-a-osasuna": "osasuna",
  "r-racing-club": "racing", "sevilla-fc": "sevilla", "valencia-cf": "valencia", "villarreal-cf": "villarreal",
  "d-alaves": "alaves",
};
export const slugDe = (slug) => RAROS[slug] ?? slug;

const sinTildes = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palabras = (s) => sinTildes(s).split(/[^a-z]+/).filter((p) => p.length > 2);

/**
 * id de LaLiga → probabilidad, e id de LaLiga → id en futbolfantasy. `plantilla`: los del club en la API. Vale el valor exacto de
 * hoy o el de ayer si solo lo tiene uno; si no, que coincida el nombre y no haya otro igual.
 */
export function emparejar(leidos, plantilla) {
  const prob = {};
  const ids = {};
  const libres = new Set(plantilla);
  const unico = (js) => (js.length === 1 ? js[0] : null);
  const poner = (l, j) => {
    prob[j.id] = l.prob;
    ids[j.id] = l.id;
    libres.delete(j);
  };
  const pendientes = leidos.filter((l) => {
    const j = l.valor && unico([...libres].filter((x) => x.valor === l.valor || x.valor === l.valor - l.cambio));
    // Los más baratos comparten valor: ahí tiene que cuadrar algo más.
    const cuadra = j && (l.valor > VALOR_COMUN || l.puntos === j.puntos || palabras(j.nombre).some((p) => palabras(l.nombre).includes(p)));
    if (cuadra) poner(l, j);
    return !cuadra;
  });
  const sin = pendientes.filter((l) => {
    const suyas = palabras(l.nombre);
    const j = unico([...libres].filter((x) => palabras(x.nombre).some((p) => suyas.includes(p))));
    const otro = pendientes.some((o) => o !== l && j && palabras(j.nombre).some((p) => palabras(o.nombre).includes(p)));
    if (j && !otro) poner(l, j);
    return !j || otro;
  });
  return { prob, ids, sin: sin.map((l) => l.nombre) };
}

/** Cada cuánto se relee un club: el once suele confirmarse una hora antes del partido. */
export function caduca(faltan) {
  if (faltan < 3 * HORA) return 0.4 * HORA;
  return faltan < 72 * HORA ? 6 * HORA : 24 * HORA;
}
