/**
 * Cliente de solo lectura de la API de LaLiga Fantasy.
 *
 * La API no está documentada por LaLiga. Las rutas y el login (Azure AD B2C con
 * PKCE, con el client id de la app móvil) están contrastados con dos proyectos
 * públicos: PlatanosVerdes/laliga-fantasy y jesus33lcc/laliga-fantasy-api.
 *
 * Aquí solo hay GET: este Worker no puede pujar, vender ni pagar cláusulas.
 */

const POLITICA = "B2C_1A_5ULAIP_PARAMETRIZED_SIGNIN";
const CLIENT_ID = "af88bcff-1157-40a0-b579-030728aacf0b";
const REDIRECT_URI = "authredirect://com.lfp.laligafantasy";
const SCOPE = "openid offline_access";
const COMPETICION = "/api/v1/competition/1";
const TIMEOUT_MS = 15_000;

export type Bases = { api: string; login: string };

export type Sesion = {
  bearer: string;
  refreshToken: string;
  /** Milisegundos desde época. */
  caducaEn: number;
};

export type LoginPendiente = { verifier: string; state: string; creadoEn: number };

export class ErrorLaLiga extends Error {
  readonly status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
}

type Json = Record<string, unknown>;

// ---------- Login ----------

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function aleatorio(n: number): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(n)));
}

export async function crearLogin(
  bases: Bases,
  ahora: number
): Promise<{ url: string; pendiente: LoginPendiente }> {
  const verifier = aleatorio(40);
  const state = aleatorio(16);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const params = new URLSearchParams({
    p: POLITICA,
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    code_challenge: base64Url(new Uint8Array(digest)),
    code_challenge_method: "S256",
    state,
    nonce: aleatorio(16),
  });
  return {
    url: `${bases.login}/laligadspprob2c.onmicrosoft.com/oauth2/v2.0/authorize?${params}`,
    pendiente: { verifier, state, creadoEn: ahora },
  };
}

/** Saca el código de la dirección authredirect://… que se pega tras el login. */
export function extraerCodigo(pegado: string, stateEsperado: string): string {
  const texto = pegado.trim().replace(/^["']|["']$/g, "");
  const i = texto.indexOf("?");
  if (!texto.startsWith("authredirect://") || i === -1) {
    throw new ErrorLaLiga(400, "Eso no es la dirección final: tiene que empezar por authredirect://");
  }
  const params = new URLSearchParams(texto.slice(i + 1));
  const error = params.get("error_description") ?? params.get("error");
  if (error) throw new ErrorLaLiga(400, `LaLiga devolvió un error: ${error}`);
  if (params.get("state") !== stateEsperado) {
    throw new ErrorLaLiga(400, "Esa dirección es de otro intento de login: empieza de nuevo.");
  }
  const code = params.get("code");
  if (!code) throw new ErrorLaLiga(400, "La dirección pegada no contiene ningún código.");
  return code;
}

async function pedirToken(
  bases: Bases,
  campos: Record<string, string>,
  refreshAnterior: string | null,
  ahora: number
): Promise<Sesion> {
  const res = await fetch(
    `${bases.login}/laligadspprob2c.onmicrosoft.com/oauth2/v2.0/token?p=${POLITICA}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE, ...campos }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    // El cuerpo podría llevar datos del login: solo se cuenta el código HTTP.
    await res.body?.cancel();
    throw new ErrorLaLiga(res.status, `El login de LaLiga respondió HTTP ${res.status}`);
  }
  const t = (await res.json()) as Json;
  const bearer = texto(t.id_token) ?? texto(t.access_token);
  const refreshToken = texto(t.refresh_token) ?? refreshAnterior;
  if (!bearer || !refreshToken) {
    throw new ErrorLaLiga(502, "El login de LaLiga no devolvió una sesión renovable");
  }
  return { bearer, refreshToken, caducaEn: caducidad(bearer, t, ahora) };
}

function caducidad(jwt: string, respuesta: Json, ahora: number): number {
  try {
    const payload = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const exp = Number((JSON.parse(atob(payload)) as Json).exp);
    if (exp > 0) return exp * 1000;
  } catch {
    // No es un JWT legible: vale lo que diga la respuesta.
  }
  return ahora + (numero(respuesta.expires_in) ?? 3600) * 1000;
}

export function canjearCodigo(bases: Bases, code: string, verifier: string, ahora: number) {
  return pedirToken(
    bases,
    { grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: verifier },
    null,
    ahora
  );
}

export function renovar(bases: Bases, sesion: Sesion, ahora: number) {
  return pedirToken(
    bases,
    { grant_type: "refresh_token", refresh_token: sesion.refreshToken },
    sesion.refreshToken,
    ahora
  );
}

// ---------- Lecturas ----------

export async function leer(bases: Bases, ruta: string, bearer: string | null): Promise<unknown> {
  const headers: Record<string, string> = {
    "x-app": "2",
    "x-lang": "es",
    Referer: "https://fantasy.laliga.com/",
  };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const res = await fetch(`${bases.api}${ruta}?x-lang=es`, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new ErrorLaLiga(res.status, `LaLiga Fantasy respondió HTTP ${res.status}`);
  }
  return res.json();
}

export const RUTAS = {
  ligas: `${COMPETICION}/leagues`,
  clasificacion: (liga: string) => `${COMPETICION}/leagues/${encodeURIComponent(liga)}/standing`,
  plantilla: (liga: string, equipo: string) =>
    `${COMPETICION}/leagues/${encodeURIComponent(liga)}/teams/${encodeURIComponent(equipo)}`,
  jugadores: `${COMPETICION}/players`,
  semana: `${COMPETICION}/week/current`,
  clubes: "/api/v3/teams-master",
};

// ---------- Normalización ----------

export type Equipo = { id: string; nombre: string; puntos: number | null; posicion: number | null };

export type JugadorLiga = {
  id: string;
  nombre: string;
  posicion: string | null;
  club: string | null;
  estado: string | null;
  equipoId: string;
  valor: number;
  clausula: number | null;
  /** ISO; null si no hay bloqueo conocido. */
  bloqueadaHasta: string | null;
  blindadoHasta: string | null;
  puntos: number | null;
  media: number | null;
};

export type Semana = { numero: number; enJuego: boolean; empieza: string | null };

export type DatosLiga = {
  liga: string;
  actualizadoEn: string;
  semana: Semana | null;
  equipos: Equipo[];
  jugadores: JugadorLiga[];
};

export type FichaMaestra = {
  nombre: string;
  posicion: string | null;
  club: string | null;
  estado: string | null;
  puntos: number | null;
  media: number | null;
};

const POSICIONES: Record<string, string> = {
  "1": "Portero",
  "2": "Defensa",
  "3": "Centrocampista",
  "4": "Delantero",
};

function texto(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  return typeof v === "number" ? String(v) : null;
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function objeto(v: unknown): Json {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
}

function lista(v: unknown, que: string): Json[] {
  if (!Array.isArray(v)) throw new ErrorLaLiga(502, `Respuesta inesperada de LaLiga (${que})`);
  return v.map(objeto);
}

function fechaIso(v: unknown): string | null {
  const t = texto(v);
  if (!t) return null;
  // Alguna fecha llega sin zona horaria; en esta API significa UTC.
  const conZona = /(?:Z|[+-]\d\d:?\d\d)$/.test(t) ? t : `${t.replace(" ", "T")}Z`;
  const ms = Date.parse(conZona);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function normalizarLigas(crudo: unknown): { id: string; nombre: string }[] {
  return lista(crudo, "ligas").flatMap((l) => {
    const id = texto(l.id);
    return id ? [{ id, nombre: texto(l.name) ?? id }] : [];
  });
}

export function normalizarClasificacion(crudo: unknown): Equipo[] {
  const equipos = lista(crudo, "clasificación").flatMap((fila) => {
    const equipo = objeto(fila.team);
    const id = texto(equipo.id) ?? texto(fila.teamId) ?? texto(fila.id);
    if (!id) return [];
    const nombre =
      texto(fila.manager) ??
      texto(objeto(equipo.manager).managerName) ??
      texto(fila.name) ??
      texto(equipo.name) ??
      id;
    return [
      {
        id,
        nombre,
        puntos: numero(fila.points) ?? numero(equipo.teamPoints) ?? numero(equipo.points),
        posicion: numero(fila.position),
      },
    ];
  });
  if (equipos.length === 0) throw new ErrorLaLiga(502, "LaLiga devolvió una clasificación vacía");
  return equipos;
}

export function normalizarMaestro(jugadores: unknown, clubes: unknown): Record<string, FichaMaestra> {
  const nombresClub = new Map(lista(clubes, "clubes").map((c) => [texto(c.id), texto(c.name)]));
  const salida: Record<string, FichaMaestra> = {};
  for (const j of lista(jugadores, "jugadores")) {
    const id = texto(j.id);
    if (!id) continue;
    salida[id] = {
      nombre: texto(j.nickname) ?? texto(j.name) ?? id,
      posicion: POSICIONES[texto(j.positionId) ?? ""] ?? null,
      club: nombresClub.get(texto(j.teamId)) ?? null,
      estado: texto(j.playerStatus),
      puntos: numero(j.points),
      media: numero(j.averagePoints),
    };
  }
  return salida;
}

export function normalizarPlantilla(
  crudo: unknown,
  equipoId: string,
  maestro: Record<string, FichaMaestra>
): JugadorLiga[] {
  const plantilla = objeto(crudo);
  const filas = plantilla.players ?? plantilla.playersTeams ?? plantilla.teamPlayers;
  return lista(filas, "plantilla").flatMap((fila) => {
    const pm = objeto(fila.playerMaster);
    const id = texto(pm.id);
    if (!id || texto(pm.positionId) === "5") return []; // 5 = entrenador
    const ficha = maestro[id];
    return [
      {
        id,
        nombre: ficha?.nombre ?? texto(pm.nickname) ?? texto(pm.name) ?? id,
        posicion: ficha?.posicion ?? POSICIONES[texto(pm.positionId) ?? ""] ?? null,
        club: ficha?.club ?? null,
        estado: ficha?.estado ?? texto(pm.playerStatus),
        equipoId,
        valor: numero(pm.marketValue) ?? 0,
        clausula: numero(fila.buyoutClause),
        bloqueadaHasta: fechaIso(fila.buyoutClauseLockedEndTime),
        blindadoHasta: fechaIso(fila.shieldedEndDate),
        puntos: ficha?.puntos ?? numero(pm.points),
        media: ficha?.media ?? numero(pm.averagePoints),
      },
    ];
  });
}

export function normalizarSemana(crudo: unknown): Semana | null {
  const s = objeto(crudo);
  const n = numero(s.weekNumber);
  if (n === null) return null;
  return { numero: n, enJuego: s.isLive === true, empieza: fechaIso(s.openingWeekDate) };
}
