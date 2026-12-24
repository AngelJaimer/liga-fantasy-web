export const eur = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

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

export const ESTADOS: Record<string, string> = {
  injured: "Lesionado",
  doubtful: "Duda",
  suspended: "Sancionado",
  out_of_league: "Fuera de LaLiga",
};
