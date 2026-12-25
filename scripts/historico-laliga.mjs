/**
 * Descarga de la API pública de LaLiga Fantasy (sin login) el histórico diario
 * de valor de mercado de cada jugador. Lo usa scripts/calcular-proyecciones.mjs.
 *
 * La API no está documentada: se va despacio (pocas peticiones a la vez y con
 * pausa) y un 403/429 corta la ejecución en vez de insistir.
 */
const API = "https://fantasy-api.llt-services.com/api";
const HEADERS = { "x-app": "2", "x-lang": "es", Referer: "https://fantasy.laliga.com/" };
const EN_PARALELO = 3;
const PAUSA_MS = 250;
const POSICION_ENTRENADOR = "5";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Bloqueado extends Error {}

async function pedir(ruta) {
  for (let intento = 0; ; intento++) {
    let res;
    try {
      res = await fetch(`${API}${ruta}?x-lang=es`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      if (intento >= 2) throw err;
      await sleep(1000 * 2 ** intento);
      continue;
    }
    if (res.status === 403 || res.status === 429) {
      throw new Bloqueado(`LaLiga respondió HTTP ${res.status}: se para aquí`);
    }
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if (intento >= 2) throw new Error(`HTTP ${res.status} en ${ruta}`);
    await sleep(1000 * 2 ** intento);
  }
}

/**
 * Los entrenadores van marcados: también se fichan y tienen cláusula, pero su valor se mueve distinto.
 * @returns {Promise<{id: string, entrenador: boolean, valores: {fecha: string, valor: number}[]}[]>}
 */
export async function descargarHistoricos(onProgreso) {
  const jugadores = (await pedir("/v1/competition/1/players")).filter((j) => Number(j.marketValue) > 0);
  const salida = [];
  let siguiente = 0;
  let fallos = 0;

  async function trabajador() {
    while (siguiente < jugadores.length) {
      const j = jugadores[siguiente++];
      try {
        const filas = await pedir(`/v1/competition/1/player/${j.id}/market-value`);
        const valores = (Array.isArray(filas) ? filas : [])
          .map((f) => ({ fecha: String(f.date).slice(0, 10), valor: Number(f.marketValue) }))
          .filter((f) => f.valor > 0)
          .sort((a, b) => a.fecha.localeCompare(b.fecha));
        if (valores.length > 0) salida.push({ id: String(j.id), entrenador: String(j.positionId) === POSICION_ENTRENADOR, valores });
      } catch (err) {
        if (err instanceof Bloqueado) throw err;
        fallos++;
      }
      onProgreso?.(salida.length, jugadores.length);
      await sleep(PAUSA_MS);
    }
  }
  await Promise.all(Array.from({ length: EN_PARALELO }, trabajador));

  if (fallos > jugadores.length * 0.1) {
    throw new Error(`Fallaron ${fallos} de ${jugadores.length} históricos`);
  }
  return salida;
}
