export const eur = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** En millones desde 100.000 €, para comparar de un vistazo: 48100127 → "48,10 M€". */
export const corto = (n: number | null) =>
  n === null || Math.abs(n) < 1e5
    ? eur(n)
    : `${(n / 1e6).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M€`;

/** Como se le llama al hablar: "Real Betis" → "Betis", "Getafe CF" → "Getafe". */
/** Para comparar textos: «Á. Vallés» y «a. valles» son lo mismo. */
export const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const clubCorto = (nombre: string) =>
  nombre
    .replace(/^(UD|FC|RCD|RC|C\.A\.|SD|CD|CE|AD|R\.) /, "")
    .replace(/ (CF|FC|UD|BP|Club|Vallecano|de Madrid)$/, "")
    .replace(/^Real (?!Madrid|Sociedad)/, "")
    .replace("Deportivo Alavés", "Alavés");

/** "hace 12 min", "hace 3 h". */
export function hace(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 1) return "ahora mismo";
  if (min < 90) return `hace ${min} min`;
  return min < 48 * 60 ? `hace ${Math.round(min / 60)} h` : `hace ${Math.round(min / 1440)} días`;
}

/** 0.123 → "+12%" */
export const pct = (n: number | null, decimales = 0) =>
  n === null ? "—" : `${n > 0 ? "+" : ""}${(n * 100).toFixed(decimales).replace(".", ",")}%`;

export const colorCambio = (n: number | null) =>
  n === null || n === 0 ? "" : n > 0 ? "text-emerald-400" : "text-red-400";

export const fechaHora = (ms: number) =>
  new Date(ms).toLocaleString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** 6.43 → "6,4" */
export const puntos = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "2 ene" */
export const diaMes = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

export const ESTADOS: Record<string, string> = {
  injured: "Lesionado",
  doubtful: "Duda",
  suspended: "Sancionado",
  out_of_league: "Fuera de LaLiga",
};
