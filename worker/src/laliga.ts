/**
 * Cliente de solo lectura de la API de LaLiga Fantasy.
 *
 * La API no está documentada por LaLiga. Las rutas y el login (Azure AD B2C con
 * PKCE, con el client id de la app móvil) están contrastados con dos proyectos
 * públicos: PlatanosVerdes/laliga-fantasy y jesus33lcc/laliga-fantasy-api.
 *
 * Aquí solo hay GET: este Worker no puede pujar, vender ni pagar cláusulas.
 */

import type { Blindajes, Movimiento, Saldos, Rapidez } from "./saldos.ts";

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
  yo: "/api/v4/user/me",
  ligas: `${COMPETICION}/leagues`,
  dinero: (equipo: string) => `${COMPETICION}/teams/${encodeURIComponent(equipo)}/money`,
  // En singular: el mercado cuelga de /league/, no de /leagues/.
  mercado: (liga: string) => `${COMPETICION}/league/${encodeURIComponent(liga)}/market`,
  clasificacion: (liga: string) => `${COMPETICION}/leagues/${encodeURIComponent(liga)}/standing`,
  /** Sin la palabra «week»: con ella responde 404. */
  jornada: (liga: string, n: number) =>
    `${COMPETICION}/leagues/${encodeURIComponent(liga)}/standing/${n}`,
  plantilla: (liga: string, equipo: string) =>
    `${COMPETICION}/leagues/${encodeURIComponent(liga)}/teams/${encodeURIComponent(equipo)}`,
  /** De más reciente a más antiguo, en páginas de tamaño variable. */
  actividad: (liga: string, pagina: number) =>
    `${COMPETICION}/leagues/${encodeURIComponent(liga)}/activity/${pagina}`,
  /** Las recibidas por un jugador propio; el id es el de su ficha en el equipo. */
  ofertas: (liga: string, ficha: string) =>
    `${COMPETICION}/league/${encodeURIComponent(liga)}/playerTeam/${encodeURIComponent(ficha)}/offer`,
  jugadores: `${COMPETICION}/players`,
  semana: `${COMPETICION}/week/current`,
  recompensa: `${COMPETICION}/daily-reward`,
  clubes: "/api/v3/teams-master",
};

// ---------- Normalización ----------

export type Equipo = {
  id: string;
  nombre: string;
  puntos: number | null;
  posicion: number | null;
  /** Valor de la plantilla según LaLiga, entrenadores incluidos. */
  valor?: number | null;
};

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

export type Entrenador = { id: string; nombre: string; club: string | null; equipoId: string };

export type Semana = {
  numero: number;
  enJuego: boolean;
  empieza: string | null;
  cierra: string | null;
};

export type PuntosJornada = { equipoId: string; puntos: number };

export type EnMercado = {
  id: string;
  nombre: string;
  posicion: string | null;
  club: string | null;
  valor: number;
  precio: number | null;
  cierra: string | null;
  /** true si lo vende otro mánager; false si es un agente libre. */
  deManager: boolean;
};

export type MercadoPublico = { actualizadoEn: string; jugadores: EnMercado[] };

export type DatosLiga = {
  liga: string;
  actualizadoEn: string;
  semana: Semana | null;
  equipos: Equipo[];
  jugadores: JugadorLiga[];
  /** null si no se pudo leer. */
  mercado: EnMercado[] | null;
  /** El equipo de la cuenta conectada; null si no se pudo identificar. */
  miEquipo: MiEquipo | null;
  /** null si no se pudo leer el tablón o falta el id de los mánagers. */
  saldos: Saldos | null;
  /** Falta en los datos guardados antes de contarlos. */
  blindajes?: Blindajes | null;
  /** Lo que tarda cada equipo en robar a quien se abre. */
  rapidez?: Record<string, Rapidez> | null;
  /** Si la liga deja usar las 5 formaciones premium; null si no se sabe. */
  masFormaciones?: boolean | null;
  /** Lo que tiene activado de las ligas premium; null si no se sabe. */
  funciones?: { capitan: boolean; banquillo: boolean; entrenador: boolean; formaciones: boolean } | null;
  /** Aparte de los jugadores: no tienen ni cláusula que pagar ni puesto en el once. */
  entrenadores?: Entrenador[];
};

export type MiEquipo = {
  id: string;
  saldo: number | null;
  /** Saldo menos lo comprometido en pujas; null si no se pudo leer. */
  disponible: number | null;
  /** Por los que tiene puestos a la venta; null si no se pudieron leer. */
  ofertas?: Oferta[] | null;
  /** Las suyas aún sin resolver: ya están descontadas de `disponible`. */
  pujas?: Puja[] | null;
};

export type Puja = { jugadorId: string; importe: number };

export type Oferta = { jugadorId: string; importe: number; /** Equipo que la hace; null si es LaLiga. */ de: string | null };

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

/** Si la liga tiene alguna función premium; null si la respuesta no lo dice. */
export function esPremium(crudo: unknown, id: string): boolean | null {
  const liga = lista(crudo, "ligas").find((l) => texto(l.id) === id);
  const funciones = objeto(objeto(liga?.config).premiumFeatures);
  return Object.keys(funciones).length ? Object.values(funciones).some(Boolean) : null;
}

/** Lo que tiene activado; null si la respuesta no lo dice. Lo que no nombre, se da por quitado. */
export function funcionesPremium(crudo: unknown, id: string): DatosLiga["funciones"] {
  const liga = lista(crudo, "ligas").find((l) => texto(l.id) === id);
  const f = objeto(objeto(liga?.config).premiumFeatures);
  if (!Object.keys(f).length) return null;
  return { capitan: f.captain === true, banquillo: f.bench === true, entrenador: f.coach === true, formaciones: f.formations === true };
}

/** Cuánto da y cuántas veces al día se cobra la recompensa por ver un anuncio. */
export function normalizarRecompensa(crudo: unknown): { veces: number; normal: number; premium: number } | null {
  const filas = lista(crudo, "recompensas");
  const de = (tipo: string) => filas.find((f) => f.leagueType === tipo);
  const veces = numero(de("private")?.dailyLimit);
  const normal = numero(de("private")?.money);
  const premium = numero(de("premium")?.money);
  return veces && normal && premium ? { veces, normal, premium } : null;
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
        valor: numero(equipo.teamValue) ?? numero(fila.teamValue),
      },
    ];
  });
  if (equipos.length === 0) throw new ErrorLaLiga(502, "LaLiga devolvió una clasificación vacía");
  return equipos;
}

function idUsuario(fila: Json): string | null {
  const equipo = objeto(fila.team);
  return (
    texto(objeto(equipo.manager).id) ??
    texto(equipo.managerId) ??
    texto(fila.managerId) ??
    texto(fila.userId)
  );
}

/** Busca en la clasificación el equipo del usuario conectado. */
/** Los propios en venta que tienen alguna oferta. */
export function fichasConOferta(mercado: unknown, equipoId: string): { jugadorId: string; ficha: string }[] {
  return lista(mercado, "mercado").flatMap((fila) => {
    const jugadorId = texto(objeto(fila.playerMaster).id);
    const ficha = texto(objeto(fila.playerTeam).playerTeamId);
    return jugadorId && ficha && texto(objeto(fila.sellerTeam).id) === equipoId && (numero(fila.numberOfOffers) ?? 0) > 0
      ? [{ jugadorId, ficha }]
      : [];
  });
}

export function normalizarOfertas(crudo: unknown, jugadorId: string): Oferta[] {
  return lista(Array.isArray(crudo) ? crudo : objeto(crudo).data, "ofertas").flatMap((o) => {
    const importe = numero(o.money);
    const estado = texto(o.status);
    if (!importe || (estado && estado !== "pending")) return [];
    return [{ jugadorId, importe, de: o.isFromMarket === true ? null : texto(objeto(o.buyerTeam).id) }];
  });
}

/** Las pujas propias vienen dentro de cada jugador del mercado. */
export function normalizarPujas(mercadoCrudo: unknown): Puja[] {
  return lista(mercadoCrudo, "mercado").flatMap((fila) => {
    const jugadorId = texto(objeto(fila.playerMaster).id);
    const puja = [fila.bid, fila.offer, fila.myOffer].map(objeto).find((p) => numero(p.money));
    const estado = texto(puja?.status);
    return jugadorId && puja && (!estado || estado === "pending") ? [{ jugadorId, importe: numero(puja.money)! }] : [];
  });
}

export function equipoPropio(clasificacion: unknown, yo: unknown): string | null {
  const usuario = objeto(yo);
  const mio = texto(usuario.id) ?? texto(usuario.userId);
  if (!mio) return null;
  for (const fila of lista(clasificacion, "clasificación")) {
    const equipo = objeto(fila.team);
    if (idUsuario(fila) === mio) return texto(equipo.id) ?? texto(fila.teamId);
  }
  return null;
}

export function normalizarDinero(crudo: unknown): Omit<MiEquipo, "id"> {
  const d = objeto(crudo);
  const saldo = numero(d.teamMoney);
  return { saldo, disponible: saldo === null ? null : saldo - (numero(d.teamInvestment) ?? 0) };
}

/** El tablón nombra a los mánagers por su id de usuario, no por el de su equipo. */
export function usuariosDe(clasificacion: unknown): Record<string, string> {
  return Object.fromEntries(
    lista(clasificacion, "clasificación").flatMap((fila) => {
      const equipo = objeto(fila.team);
      const usuario = idUsuario(fila);
      const id = texto(equipo.id) ?? texto(fila.teamId);
      return usuario && id ? [[usuario, id]] : [];
    })
  );
}

export function normalizarActividad(crudo: unknown): Movimiento[] {
  return lista(Array.isArray(crudo) ? crudo : objeto(crudo).data, "tablón").flatMap((e) => {
    const cuando = fechaIso(e.createdAt);
    const tipo = numero(e.activityTypeId);
    if (!cuando || tipo === null) return [];
    const m = {
      tipo,
      en: Date.parse(cuando),
      usuario1: texto(e.user1Id),
      usuario2: texto(e.user2Id),
      jugador: texto(e.playerMasterId),
      importe: numero(e.amount) ?? 0,
    };
    return [{ id: texto(e.id) ?? Object.values(m).join("/"), ...m }];
  });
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

export function normalizarEntrenadores(crudo: unknown, equipoId: string, maestro: Record<string, FichaMaestra>): Entrenador[] {
  const plantilla = objeto(crudo);
  const filas = plantilla.players ?? plantilla.playersTeams ?? plantilla.teamPlayers;
  return lista(filas, "plantilla").flatMap((fila) => {
    const pm = objeto(fila.playerMaster);
    const id = texto(pm.id);
    if (!id || texto(pm.positionId) !== "5") return [];
    return [{ id, nombre: maestro[id]?.nombre ?? texto(pm.nickname) ?? texto(pm.name) ?? id, club: maestro[id]?.club ?? null, equipoId }];
  });
}

/**
 * Solo pasa lo que cualquiera de la liga ve en la app: la respuesta trae también
 * las pujas propias y el nombre del vendedor, y esto se publica sin clave.
 */
export function normalizarMercado(
  crudo: unknown,
  maestro: Record<string, FichaMaestra>
): EnMercado[] {
  return lista(crudo, "mercado").flatMap((fila) => {
    const pm = objeto(fila.playerMaster);
    const id = texto(pm.id);
    if (!id || texto(pm.positionId) === "5") return [];
    const ficha = maestro[id];
    return [
      {
        id,
        nombre: ficha?.nombre ?? texto(pm.nickname) ?? texto(pm.name) ?? id,
        posicion: ficha?.posicion ?? POSICIONES[texto(pm.positionId) ?? ""] ?? null,
        club: ficha?.club ?? null,
        valor: numero(pm.marketValue) ?? 0,
        precio: numero(fila.salePrice),
        cierra: fechaIso(fila.expirationDate),
        deManager: texto(fila.discr) !== "marketPlayerLeague",
      },
    ];
  });
}

export function normalizarSemana(crudo: unknown): Semana | null {
  const s = objeto(crudo);
  const n = numero(s.weekNumber);
  if (n === null) return null;
  return {
    numero: n,
    enJuego: s.isLive === true,
    empieza: fechaIso(s.openingWeekDate),
    cierra: fechaIso(s.closingWeekDate),
  };
}

/** `weekNumber` pasa a la siguiente jornada al cerrar la anterior, salvo tras la última. */
export function jornadasCerradas(s: Semana, ahora: number): number {
  const actualCerrada = !s.enJuego && s.cierra !== null && Date.parse(s.cierra) < ahora;
  return actualCerrada ? s.numero : s.numero - 1;
}

/** null si nadie ha puntuado: la jornada aún no tiene resultados. */
export function normalizarJornada(crudo: unknown): PuntosJornada[] | null {
  const filas = lista(crudo, "jornada").flatMap((fila) => {
    const equipo = objeto(fila.team);
    const equipoId = texto(equipo.id) ?? texto(fila.teamId) ?? texto(fila.id);
    return equipoId ? [{ equipoId, puntos: numero(fila.points) ?? 0 }] : [];
  });
  return filas.some((f) => f.puntos > 0) ? filas : null;
}

export type LigaElegida = { id: string; nombre: string };

/** Cómo va una cuenta, para /admin y la página Cuenta. */
export type Estado = {
  conectado: boolean;
  loginCaducado: boolean;
  /** La primera es la principal: la que se ve sin clave en Premios y Mercado. */
  ligas: (LigaElegida & { ultimaActualizacion: string | null; ultimoError: string | null })[];
  /** De la cuenta o, si no, de la primera liga que falle. */
  ultimoError: string | null;
  enPausaHasta: string | null;
  /** Nombre del chat de Telegram que recibe los avisos. */
  avisos: string | null;
  ultimoFalloAviso: string | null;
};
