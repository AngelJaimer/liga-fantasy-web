/**
 * Lee la página de un club en futbolfantasy.com. Antes del partido cada jugador lleva la probabilidad
 * de ser titular; cuando el once es oficial, pone «Titular» o «Suplente» en ese mismo sitio.
 */
export type Leido = {
  /** El suyo en futbolfantasy. */
  id: string;
  nombre: string;
  prob: number;
  valor: number | null;
  cambio: number;
  puntos: number;
};
export type Pagina = { jornada: number | null; confirmado: boolean; jugadores: Leido[] };

const JUEGAN = 11;
const OFICIAL: Record<string, number> = { Titular: 1, Suplente: 0 };

/** Los jugadores de la página, uno por id aunque salga en varios sitios. */
export function leerPagina(html: string): Pagina {
  const jornada = Number(html.match(/class="jornada">\s*(\d+)\s*</)?.[1]) || null;
  const vistos = new Map<string, Leido>();
  let titulares = 0;
  for (const trozo of html.split(/<div class="jugador_(?=\d+ )/).slice(1)) {
    const id = trozo.match(/^\d+/)![0];
    const ficha = trozo.match(/<a\s+class="camiseta[^>]*>/)?.[0];
    if (!ficha || vistos.has(id)) continue;
    const dato = (n: string) => ficha.match(new RegExp(`data-${n}="([^"]*)"`))?.[1];
    const texto = dato("probabilidad")?.trim() ?? "";
    const prob = OFICIAL[texto] ?? (/^\d+\s*%$/.test(texto) ? parseInt(texto, 10) / 100 : null);
    if (prob === null) continue;
    if (texto === "Titular") titulares++;
    vistos.set(id, {
      id,
      nombre: (ficha.match(/\/jugadores\/([^/"]+)/)?.[1] ?? "").replace(/-/g, " "),
      prob,
      valor: Number(dato("valor-laliga-fantasy")) || null,
      cambio: Number(dato("valor-diff-laliga-fantasy")) || 0,
      puntos: Number(dato("puntos-totales-laliga-fantasy") ?? NaN),
    });
  }
  return { jornada, confirmado: titulares >= JUEGAN, jugadores: [...vistos.values()] };
}
