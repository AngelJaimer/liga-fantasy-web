// Prueba el Worker de verdad (workerd, vía `wrangler dev`) contra una LaLiga falsa.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const ADMIN = "admin-de-prueba-1234";
const READ = "lectura-de-prueba-1234";
const ORIGEN = "https://angeljaimer.github.io";
const C = "/api/v1/competition/1";
const FUTURO = "2099-01-01T00:00:00+01:00";

const TOKEN = `123456:${"a".repeat(35)}`;
const telegram = { updates: [], mensajes: [] };
/** Se cambia para que una cláusula esté a punto de abrirse. */
let bloqueo = FUTURO;
let dinero = 5000;

const falso = { valido: "", refresh: "", renovaciones: 0, romper: null, peticiones: 0, metodos: new Set(), otras: new Set(), paginas: 0, onces: "probable" };
const jwt = (n, segundos) =>
  `x.${Buffer.from(JSON.stringify({ n, exp: Math.floor(Date.now() / 1000) + segundos })).toString("base64url")}.x`;

const DIA = 86_400_000;
const hace = (dias) => new Date(Date.now() - dias * DIA).toISOString();
/** La jornada 18 empieza en 65 minutos: ya se miran sus onces. */
const EMPIEZA = new Date(Date.now() + 65 * 60_000).toISOString();
const evento = (id, activityTypeId, dias, x) => ({ id, activityTypeId, createdAt: hace(dias), ...x });
/** 10 páginas (más de las que se leen de una vez), de lo más nuevo a lo más viejo. */
let tablon = [
  [evento("v", 33, 1.5, { user1Id: "u1", playerMasterId: 50, amount: 2_000_000 })],
  ...Array.from({ length: 8 }, (_, i) => [evento(`r${i}`, 6, 2 + i, { user1Id: "u1", amount: 1_000_000 })]),
  [evento("c", 31, 10.5, { user1Id: "u1", playerMasterId: 50, amount: 3_000_000 })],
];

function rutas(ruta) {
  return {
    [`${C}/week/current`]: { weekNumber: 18, isLive: false, openingWeekDate: hace(-5) },
    "/api/v3/teams-master": [{ id: "4", name: "FC Barcelona" }],
    [`${C}/players`]: [
      { id: "10", nickname: "Lamine", positionId: "4", teamId: "4", points: 90, averagePoints: 7.5, playerStatus: "ok" },
    ],
    "/api/v4/user/me": { id: "u2" },
    [`${C}/teams/T2/money`]: { teamMoney: dinero, teamInvestment: 1200 },
    [`${C}/daily-reward`]: [{ leagueType: "private", money: 100000, dailyLimit: 2 }, { leagueType: "premium", money: 200000, dailyLimit: 2 }],
    [`${C}/leagues`]: [{ id: "L1", name: "Los amigos", config: { premiumFeatures: { captain: true, coach: true, bench: false, formations: true } } }, { id: "L2", name: "La oficina" }],
    [`${C}/teams/T8/money`]: { teamMoney: dinero, teamInvestment: 0 },
    [`${C}/leagues/L2/standing`]: [
      { id: "T8", manager: "Yo", points: 7, position: 1, team: { id: "T8", manager: { id: "u2" } } },
      { id: "T9", manager: "Carla", points: 5, position: 2, team: { id: "T9", manager: { id: "u9" } } },
    ],
    [`${C}/leagues/L2/activity/0`]: [evento("o", 31, 3, { user1Id: "u9", playerMasterId: 10, amount: 4_000_000 })],
    [`${C}/league/L2/market`]: [
      { discr: "marketPlayerLeague", salePrice: 300, expirationDate: FUTURO, playerMaster: { id: "10", marketValue: 100 } },
    ],
    [`${C}/leagues/L2/teams/T8`]: { players: [] },
    [`${C}/leagues/L2/teams/T9`]: {
      players: [{ buyoutClause: 160, buyoutClauseLockedEndTime: bloqueo, playerMaster: { id: "10", marketValue: 100 } }],
    },
    [`${C}/leagues/L1/standing`]: [
      { id: "T1", manager: "Ana", points: 40, position: 1, teamValue: 90_000_000, team: { id: "T1", manager: { id: "u1" } } },
      { position: 2, team: { id: "T2", teamPoints: 35, teamValue: 486_567_267, manager: { id: "u2", managerName: "Beto" } } },
    ],
    ...Object.fromEntries(
      Array.from({ length: 17 }, (_, i) => [
        `${C}/leagues/L1/standing/${i + 1}`,
        [
          { points: i === 0 ? 24 : 1, position: 1, team: { id: "T1" } },
          { points: i === 1 ? 19 : 1, position: 2, team: { id: "T2" } },
        ],
      ])
    ),
    ...Object.fromEntries(tablon.map((filas, i) => [`${C}/leagues/L1/activity/${i}`, filas])),
    [`${C}/league/L1/market`]: [
      { discr: "marketPlayerLeague", salePrice: 100, expirationDate: FUTURO, bid: { money: 777 }, playerMaster: { id: "10", marketValue: 100 } },
      { discr: "marketPlayerTeam", salePrice: 95, numberOfOffers: 3, sellerTeam: { id: "T2", manager: { managerName: "Beto" } }, playerTeam: { playerTeamId: "F11" }, playerMaster: { id: "11", nickname: "Otro", positionId: 2, marketValue: 80 } },
    ],
    [`${C}/league/L1/playerTeam/F11/offer`]: [
      { id: "o1", money: 84, status: "pending", isFromMarket: true },
      { id: "o2", money: 90, status: "pending", isFromMarket: false, buyerTeam: { id: "T1" } },
      { id: "o3", money: 99, status: "rejected", isFromMarket: true },
    ],
    [`${C}/leagues/L1/teams/T1`]: {
      players: [
        { buyoutClause: 150, buyoutClauseLockedEndTime: bloqueo, playerMaster: { id: "10", marketValue: 100 } },
        { buyoutClause: 1, playerMaster: { id: "99", nickname: "Míster", positionId: 5, marketValue: 1 } },
      ],
    },
    [`${C}/leagues/L1/teams/T2`]: {
      players: [{ buyoutClause: 90, shieldedEndDate: "2099-02-01T00:00:00", playerMaster: { id: "11", nickname: "Otro", positionId: 2, marketValue: 80 } }],
    },
  }[ruta];
}

/** Página de un club en futbolfantasy: el jugador 10 es allí el 867, y el 11, el 2. */
const paginaFF = (oficial) =>
  `<span data-probable="Alineación probable del Barcelona" data-confirmed="Alineación confirmada del Barcelona">Alineación ${oficial ? "confirmada" : "probable"} del Barcelona</span>` +
  `<span class="jornada">18</span>` +
  [867, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((id) => `<div class="jugador_${id} campo"><a class="camiseta " data-probabilidad="${oficial ? "100%" : "90%"}" href="#">`).join("");

const PUBLICAS = [`${C}/players`, `${C}/week/current`, "/api/v3/teams-master"];
const servidor = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://x");
  let cuerpo = "";
  for await (const trozo of req) cuerpo += trozo;
  const enviar = (status, obj) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  if (pathname.endsWith("/token")) {
    const p = new URLSearchParams(cuerpo);
    if (p.get("grant_type") === "refresh_token") {
      if (p.get("refresh_token") !== falso.refresh) return enviar(400, { error: "invalid_grant" });
      falso.renovaciones++;
    } else if (p.get("code") !== "bueno" || !p.get("code_verifier")) {
      return enviar(400, { error: "invalid_grant" });
    }
    // El primer token nace casi caducado, para obligar a renovar.
    const n = falso.renovaciones;
    falso.valido = jwt(n, n === 0 ? 60 : 86400);
    falso.refresh = `r${n}`;
    return enviar(200, { id_token: falso.valido, refresh_token: falso.refresh });
  }
  if (pathname === "/valores.json") {
    // El jugador 50 valía 4 M al ficharlo por 3: empezó con 4 M de cláusula.
    return enviar(200, { desde: hace(20).slice(0, 10), exacto: true, valores: { 50: Array(21).fill(4000), 10: Array(21).fill(1) } });
  }
  if (pathname === "/proyecciones.json") {
    // Todo se duplica en 7 días: 100 → 200, por encima de la cláusula de 150.
    const modelo = { bordes: [], grupos: [{ casos: 9, mediana: 2, maximos: [2] }] };
    return enviar(200, { valorMinimo: 1, modelos: { 7: modelo, 14: modelo, 30: modelo }, jugadores: { 10: { valores: [99, 100] } } });
  }
  if (pathname.startsWith("/bot")) {
    if (!pathname.startsWith(`/bot${TOKEN}/`)) return enviar(401, {});
    if (pathname.endsWith("/getMe")) return enviar(200, { ok: true, result: { username: "robos_bot" } });
    if (pathname.endsWith("/getUpdates")) return enviar(200, { ok: true, result: telegram.updates });
    telegram.mensajes.push(JSON.parse(cuerpo));
    return enviar(200, { ok: true, result: {} });
  }
  if (pathname === "/partidos.json") {
    const proximos = [{ jornada: 18, fecha: EMPIEZA, rival: "Otro", casa: true, defensa: 1, ataque: 1, gana: 0.5, empata: 0.3 }];
    return enviar(200, {
      actualizadoEn: hace(0), inicios: { 1: hace(9), 2: hace(2), 18: EMPIEZA },
      titulares: { Portero: 6, Defensa: 5, Centrocampista: 5, Delantero: 6 },
      clubes: { 4: { nombre: "Barcelona", proximos } },
      jugadores: { 10: { club: "4", estado: "ok" }, 11: { club: "4", estado: "ok" } },
      historial: { 10: { nombre: "Lamine", puntos: [6, 6], minutos: [90, 90] }, 11: { nombre: "Otro", puntos: [5, 5], minutos: [90, 90] } },
    });
  }
  if (pathname === "/alineaciones.json") return enviar(200, { actualizadoEn: hace(0), clubes: { 4: { jornada: 18, jugadores: { 10: 0.9, 11: 0.8 }, ids: { 10: "867", 11: "2" }, ruta: "barcelona" } } });
  if (pathname === "/ff/barcelona") {
    falso.paginas++;
    res.writeHead(falso.onces === "roto" ? 403 : 200, { "content-type": "text/html" });
    return res.end(paginaFF(falso.onces === "oficial"));
  }
  falso.peticiones++;
  falso.metodos.add(req.method);
  if (falso.romper?.ruta === pathname) return enviar(falso.romper.status, {});
  if (!PUBLICAS.includes(pathname) && !sesionBuena(req.headers.authorization)) return enviar(401, {});
  const r = rutas(pathname);
  return r ? enviar(200, r) : enviar(404, {});
});

/** `otras`: sesiones de más cuentas, abiertas a la vez. */
const sesionBuena = (h = "") => [falso.valido, ...falso.otras].includes(h.replace("Bearer ", ""));

let proceso, base, dir;
const admin = async (ruta, cuerpo = {}, clave = ADMIN) => {
  const res = await fetch(`${base}/admin/${ruta}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}` },
    body: JSON.stringify(cuerpo),
  });
  return { status: res.status, ...(await res.json()) };
};
const liga = (clave = READ, origen = ORIGEN) =>
  fetch(`${base}/liga`, { headers: { Authorization: `Bearer ${clave}`, Origin: origen } });

before(async () => {
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const arriba = `http://127.0.0.1:${servidor.address().port}`;
  dir = mkdtempSync(path.join(tmpdir(), "liga-"));
  const vars = { API_BASE: arriba, LOGIN_BASE: arriba, TELEGRAM_BASE: arriba, ADMIN_KEY: ADMIN, READ_KEY: READ, VALORES_URL: `${arriba}/valores.json`, ALINEACIONES_URL: `${arriba}/alineaciones.json`, ONCES_BASE: `${arriba}/ff` };
  proceso = spawn(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", "0", "--ip", "127.0.0.1", "--persist-to", dir,
      "--test-scheduled", "--show-interactive-dev-session=false",
      ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])],
    { env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" } }
  );
  let log = "";
  base = await new Promise((ok, mal) => {
    const leer = (d) => {
      log += d;
      const m = log.match(/Ready on (http:\/\/[\d.:]+)/);
      if (m) ok(m[1]);
    };
    proceso.stdout.on("data", leer);
    proceso.stderr.on("data", leer);
    proceso.on("exit", () => mal(new Error(log)));
    setTimeout(() => mal(new Error(`wrangler no arrancó:\n${log}`)), 40_000).unref();
  });
});
after(() => {
  proceso?.kill();
  servidor.closeAllConnections();
  servidor.close();
  rmSync(dir, { recursive: true, force: true });
});

test("sin la clave correcta no se entra, y las claves no son intercambiables", async () => {
  assert.equal((await liga("mala")).status, 401);
  assert.equal((await liga("")).status, 401);
  assert.equal((await liga(ADMIN)).status, 401);
  assert.equal((await admin("estado", {}, READ)).status, 401);
  assert.equal((await liga()).status, 503); // clave buena, aún sin datos
});

test("login: rechaza direcciones ajenas y acepta la buena", async () => {
  const { datos } = await admin("login/iniciar");
  const url = new URL(datos.url);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const vuelta = (state) => `authredirect://com.lfp.laligafantasy/?state=${state}&code=bueno`;
  assert.equal((await admin("login/terminar", { direccion: vuelta("otro") })).status, 400);
  assert.equal((await admin("login/terminar", { direccion: "https://login.laliga.es/?code=bueno" })).status, 400);
  assert.equal((await admin("login/terminar", { direccion: vuelta(url.searchParams.get("state")) })).status, 200);
  assert.equal((await admin("estado")).datos.conectado, true);
});

test("elige liga, renueva el token y publica los datos", async () => {
  assert.deepEqual((await admin("ligas")).datos, [{ id: "L1", nombre: "Los amigos" }, { id: "L2", nombre: "La oficina" }]);
  assert.equal(falso.renovaciones, 1);
  assert.equal((await admin("liga", { id: "ajena" })).status, 400);
  assert.equal((await admin("liga", { id: "L1" })).status, 200);
  assert.equal((await admin("actualizar")).status, 200);

  const res = await liga();
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGEN);
  const texto = await res.text();
  assert.ok(!texto.includes(falso.valido) && !texto.includes("refresh"));
  const d = JSON.parse(texto);
  assert.deepEqual(d.equipos.map((e) => [e.id, e.nombre, e.puntos, e.valor]), [["T1", "Ana", 40, 90_000_000], ["T2", "Beto", 35, 486_567_267]]);
  assert.deepEqual(d.jugadores.map((j) => j.id), ["10", "11"]); // sin el entrenador
  assert.deepEqual(d.miEquipo, {
    id: "T2", saldo: 5000, disponible: 3800,
    ofertas: [{ jugadorId: "11", importe: 84, de: null }, { jugadorId: "11", importe: 90, de: "T1" }], // sin la rechazada
    pujas: [{ jugadorId: "10", importe: 777 }],
  });
  assert.ok([24, 48].includes(d.blindajes.horas));
  assert.equal(d.masFormaciones, true);
  assert.equal(typeof d.rapidez, "object");
  assert.equal(d.jugadores[0].club, "FC Barcelona");
  assert.equal(d.jugadores[0].bloqueadaHasta, "2098-12-31T23:00:00.000Z");
  assert.equal(d.jugadores[1].blindadoHasta, "2099-02-01T00:00:00.000Z");
});

test("el mercado se ve sin clave, pero sin vendedores ni pujas propias", async () => {
  const res = await fetch(`${base}/mercado`, { headers: { Origin: ORIGEN } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGEN);
  const texto = await res.text();
  assert.ok(!texto.includes("Beto") && !texto.includes("777") && !texto.includes("Los amigos"));
  const { jugadores } = JSON.parse(texto);
  assert.deepEqual(jugadores.map((j) => [j.nombre, j.precio, j.deManager]), [["Lamine", 100, false], ["Otro", 95, true]]);
});

test("los premios salen de las jornadas y no se releen todas cada vez", async () => {
  const res = await fetch(`${base}/premios`, { headers: { Origin: ORIGEN } });
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGEN);
  const p = await res.json();
  assert.deepEqual(p.faltan, []);
  assert.equal(p.cuadra, true);
  assert.deepEqual(p.ganadores[0], { jornada: 1, puntos: 24, nombres: ["Ana"] });
  assert.deepEqual(p.ganadores[1].nombres, ["Beto"]);
  assert.deepEqual(p.equipos.map((e) => [e.nombre, e.total]), [["Ana", 42], ["Beto", 32]]);
  const antes = falso.peticiones;
  assert.equal((await admin("actualizar")).status, 200);
  assert.ok(falso.peticiones - antes < 15);
});

test("el tablón se baja a trozos, y con él completo salen los saldos", async () => {
  const saldos = async () => (await (await liga()).json()).saldos;
  const s = await saldos(); // tras dos actualizaciones: 8 páginas y luego el resto
  assert.equal(s.completo, true);
  assert.equal(s.movimientos, 10);
  // 100 − 3 + 8 + 2 = 107 M, más 11 días a dos recompensas premium como mucho.
  assert.deepEqual(s.equipos.map((e) => [e.equipoId, e.min, e.max]), [["T1", 107e6, 111.4e6]]);
  assert.deepEqual([s.equipos[0].desglose.premios, s.equipos[0].desglose.compras], [8e6, 3e6]);
  assert.equal(s.control.real, 5000);
  // Lo más probable cae entre no cobrar ninguna recompensa y cobrarlas todas.
  const { bajo, medio, alto } = s.equipos[0].probable;
  assert.ok(107e6 <= bajo && bajo <= medio && medio <= alto && alto <= 111.4e6);

  // Página nueva entera y fallo en la siguiente: queda un hueco y no se estima.
  tablon = [[evento("n", 6, 0.1, { user1Id: "u1", amount: 5_000_000 })], ...tablon];
  tablon.splice(1, 0, [evento("n2", 6, 0.2, { user1Id: "u1", amount: 5_000_000 })]);
  falso.romper = { ruta: `${C}/leagues/L1/activity/1`, status: 500 };
  assert.equal((await admin("actualizar")).status, 200);
  assert.equal((await saldos()).completo, false);
  falso.romper = null;
  for (let i = 0; i < 2; i++) assert.equal((await admin("actualizar")).status, 200);
  const t = await saldos();
  assert.deepEqual([t.completo, t.movimientos, t.equipos[0].min], [true, 12, 117e6]);
});

test("las compras y ventas de la liga se leen con clave y por equipo", async () => {
  assert.equal((await fetch(`${base}/operaciones`)).status, 401);
  const res = await fetch(`${base}/operaciones`, { headers: { Authorization: `Bearer ${READ}`, Origin: ORIGEN } });
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGEN);
  const o = await res.json();
  assert.equal(o.completo, true);
  assert.ok(o.movimientos.some((m) => m.jugador === "50" && m.de === null && m.a === "T1" && m.importe === 3e6));
  assert.deepEqual(Object.keys(o.jornadas[1]).sort(), ["T1", "T2"]);
});

test("guarda el once estimado antes de la jornada, con entrenador y lo que tiene activado la liga", async () => {
  const leer = (ruta) => fetch(`${base}${ruta}`, { headers: { Authorization: `Bearer ${READ}` } });
  assert.equal((await fetch(`${base}/alineaciones`)).status, 401);
  const { funciones, entrenadores, jugadores } = await (await leer("/liga")).json();
  assert.deepEqual(funciones, { capitan: true, banquillo: false, entrenador: true, formaciones: true });
  assert.deepEqual(entrenadores, [{ id: "99", nombre: "Míster", club: null, equipoId: "T1" }]);
  assert.ok(!jugadores.some((j) => j.id === "99"));
  const { estimaciones, reales } = await (await leer("/alineaciones")).json();
  assert.deepEqual([estimaciones.length, estimaciones[0].jornada, reales], [1, 18, {}]);
  const { lineas, capitan, entrenador, total } = estimaciones[0].equipos.T1;
  assert.deepEqual([lineas, capitan, entrenador], [[[], [], [], ["10"]], "10", "99"]);
  // Titular al 90 % con unos 6 puntos, dobles por ser capitán.
  assert.ok(total > 10 && total < 12.5);
  assert.equal(estimaciones[0].jugadores[10][1], 0.9);
});

test("los datos para revisar los saldos piden clave y no llevan nombres de mánagers ni claves", async () => {
  assert.equal((await fetch(`${base}/analisis`)).status, 401);
  const res = await fetch(`${base}/analisis`, { headers: { Authorization: `Bearer ${READ}`, Origin: ORIGEN } });
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGEN);
  const texto = await res.text();
  for (const x of ["Ana", "Beto", "Los amigos", READ, ADMIN, falso.valido]) {
    assert.ok(!texto.includes(x), `sale «${x}»: ${texto.slice(Math.max(0, texto.indexOf(x) - 60), texto.indexOf(x) + 20)}`);
  }
  assert.doesNotMatch(texto, /token|refresh/i);
  const a = JSON.parse(texto);
  assert.ok(a.movimientos.length > 0 && a.jugadores.length > 0);
  assert.equal(a.miEquipo.id, "T2");
  // El mismo saldo en varias actualizaciones se apunta una sola vez.
  assert.deepEqual(a.saldosReales.map((s) => s.saldo), [5000]);
});

test("un saldo real apuntado sustituye a la estimación, y el propio se apunta solo", async () => {
  const saldos = async () => (await (await liga()).json()).saldos;
  const { control } = await saldos();
  assert.equal(control.partida.saldo, 5000);
  const { sinPartida } = await saldos();
  assert.ok(sinPartida.max > 5000 && sinPartida.probable.medio > 5000); // sin mirar el saldo real
  assert.ok(control.min <= 5000 && control.max - control.min <= 400_000);

  assert.deepEqual((await admin("rivales")).datos.map((r) => [r.id, r.partida]), [["T1", null]]);
  assert.equal((await admin("saldo", { id: "T2", saldo: "1" })).status, 400); // el propio no
  assert.equal((await admin("saldo", { id: "T1", saldo: "164,5M" })).status, 400);
  assert.equal((await admin("saldo", { id: "T1", saldo: "1" }, READ)).status, 401);
  assert.equal((await admin("saldo", { id: "T1", saldo: "−72.009.295 €" })).status, 200);
  assert.equal((await admin("rivales")).datos[0].partida.saldo, -72_009_295);
  assert.equal((await admin("actualizar")).status, 200);
  const [t1] = (await saldos()).equipos;
  assert.deepEqual([t1.min, t1.max], [-72_009_295, -71_609_295]);

  assert.equal((await admin("saldo", { id: "T1", saldo: "" })).status, 200);
  assert.equal((await admin("actualizar")).status, 200);
  assert.equal((await saldos()).equipos[0].min, 117e6);
});

test("si falla el saldo, se sigue sabiendo cuál es mi equipo", async () => {
  falso.romper = { ruta: `${C}/teams/T2/money`, status: 500 };
  assert.equal((await admin("actualizar")).status, 200);
  assert.deepEqual((await (await liga()).json()).miEquipo.saldo, null);
  assert.equal((await (await liga()).json()).miEquipo.id, "T2");
  falso.romper = null;
});

test("si solo falla el mercado, lo demás se actualiza igual", async () => {
  falso.romper = { ruta: `${C}/league/L1/market`, status: 500 };
  assert.equal((await admin("actualizar")).status, 200);
  assert.equal((await fetch(`${base}/mercado`)).status, 503);
  assert.equal((await (await liga()).json()).jugadores.length, 2);
  falso.romper = null;
  assert.equal((await admin("actualizar")).status, 200);
});

test("avisa por Telegram antes de abrirse una cláusula rentable que se puede pagar", async () => {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const mensajes = async (n) => {
    for (let i = 0; i < 60 && telegram.mensajes.length < n; i++) await espera(200);
    return telegram.mensajes;
  };
  assert.equal((await admin("avisos", { token: "malo" })).status, 400);
  assert.equal((await admin("avisos", { token: TOKEN.replace("1", "9") })).status, 400);
  assert.match((await admin("avisos", { token: TOKEN })).error, /pulsa Iniciar/);
  telegram.updates = [{ message: { chat: { id: 7, type: "private", first_name: "Angel" } } }];
  assert.equal((await admin("avisos", { token: TOKEN })).datos.nombre, "Angel");
  assert.equal((await admin("estado")).datos.avisos, "Angel");
  assert.equal((await mensajes(1)).length, 1); // el de prueba

  const seis = 6 * 60_000;
  dinero = 1300; // 100 disponibles: no llega para 150
  bloqueo = new Date(Date.now() + seis + 1500).toISOString();
  assert.equal((await admin("actualizar")).status, 200);
  await espera(5000);
  assert.equal(telegram.mensajes.length, 1);

  // El saldo se relee al avisar: aquí ya llega, aunque al programarlo no llegaba.
  bloqueo = new Date(Date.now() + seis + 2500).toISOString();
  assert.equal((await admin("actualizar")).status, 200);
  dinero = 5000;
  const [, aviso] = await mensajes(2);
  assert.equal(aviso.chat_id, 7);
  assert.match(aviso.text, /Lamine \(Ana\), en 6 min/);
  assert.equal((await admin("actualizar")).status, 200);
  await espera(1500);
  assert.equal(telegram.mensajes.length, 2); // no se repite

  bloqueo = FUTURO;
  assert.equal((await admin("actualizar")).status, 200);
  assert.ok(!(await (await liga()).text()).includes(TOKEN));
});

test("avisa por Telegram cuando salen los onces oficiales del primer partido, una vez", async () => {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const nuevos = async (n = 1) => {
    for (let i = 0; i < 40 && telegram.mensajes.length < n; i++) await espera(200);
    await espera(500);
    return telegram.mensajes.splice(0).map((m) => m.text);
  };
  // Con los avisos puestos ya se ha mirado, pero aún no eran oficiales y falta más de media hora.
  assert.ok(falso.paginas > 0);
  telegram.mensajes.length = 0;

  const prueba = await admin("probar-onces");
  assert.deepEqual(prueba.datos, { leidos: 1, clubes: 1, confirmados: 0, fallos: [] });
  const [texto] = await nuevos();
  assert.match(texto, /^🧪 Esto es una prueba\.\n\n⏰ Barcelona – Otro: aún no veo/);
  assert.match(texto, /❔ Otro: sin confirmar \(80 %\)/);
  falso.onces = "roto";
  assert.match((await admin("probar-onces")).datos.fallos[0], /^Barcelona: HTTP 403/);
  await nuevos();

  // Al volver a activarlos se mira enseguida, y esta vez ya son oficiales.
  falso.onces = "oficial";
  assert.equal((await admin("avisos", { token: "" })).status, 200);
  assert.equal((await admin("probar-onces")).status, 409);
  assert.equal((await admin("avisos", { token: TOKEN })).status, 200);
  const avisos = await nuevos(2);
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /^✅ Avisos activados/);
  assert.match(avisos[1], /^📋 Onces oficiales: Barcelona – Otro\n\n✅ Otro: titular/);

  // No se repite, y la estimación guardada ya cuenta con ellos.
  const leidas = falso.paginas;
  assert.equal((await admin("actualizar")).status, 200);
  await espera(1500);
  assert.deepEqual([telegram.mensajes.length, falso.paginas], [0, leidas]);
  const { estimaciones } = await (await fetch(`${base}/alineaciones`, { headers: { Authorization: `Bearer ${READ}` } })).json();
  assert.equal(estimaciones[0].jugadores[11][1], 1);
});

test("sigue varias ligas sin mezclar sus datos, y avisa de las dos", async () => {
  const leer = (ruta, clave = READ) =>
    fetch(`${base}${ruta}`, { headers: clave ? { Authorization: `Bearer ${clave}` } : {} });
  const antes = await (await liga()).json();
  assert.equal((await leer("/liga?liga=L2")).status, 404);
  assert.equal((await admin("liga", { id: "L2" })).status, 200);
  assert.equal((await admin("liga", { id: "L2" })).status, 200); // repetirla no la duplica
  assert.equal((await leer("/ligas", "")).status, 401);
  assert.deepEqual(await (await leer("/ligas")).json(), [
    { id: "L1", nombre: "Los amigos", premios: true }, { id: "L2", nombre: "La oficina", premios: false },
  ]);

  assert.equal((await admin("actualizar", { liga: "L2" })).status, 200);
  const otra = await (await leer("/liga?liga=L2")).json();
  assert.deepEqual([otra.liga, otra.miEquipo.id, otra.equipos.map((e) => e.nombre)], ["La oficina", "T8", ["Yo", "Carla"]]);
  assert.deepEqual(await (await liga()).json(), antes); // la principal sigue igual
  assert.equal((await (await leer("/operaciones?liga=L2")).json()).movimientos[0].a, "T9");
  assert.ok((await (await leer("/operaciones")).json()).movimientos.length > 1);
  assert.deepEqual((await admin("rivales", { liga: "L2" })).datos.map((x) => x.id), ["T9"]);
  assert.equal((await admin("saldo", { liga: "L2", id: "T1", saldo: "1" })).status, 400);

  // Sin clave solo se ve la principal.
  assert.equal((await leer("/mercado?liga=L2", "")).status, 401);
  assert.equal((await (await leer("/mercado?liga=L2")).json()).jugadores[0].precio, 300);
  assert.equal((await (await leer("/mercado", "")).json()).jugadores[0].precio, 100);
  assert.equal((await (await leer("/premios", "")).json()).equipos.length, 2);

  // Un fallo en una liga no toca la otra, y el cron las repasa todas.
  falso.romper = { ruta: `${C}/leagues/L1/teams/T2`, status: 500 };
  assert.equal((await fetch(`${base}/__scheduled?cron=*+*+*+*+*`)).status, 200);
  falso.romper = null;
  const { ligas } = (await admin("estado")).datos;
  assert.match(ligas[0].ultimoError, /500/);
  assert.equal(ligas[1].ultimoError, null);
  assert.ok(ligas[1].ultimaActualizacion > otra.actualizadoEn);

  telegram.mensajes.length = 0;
  bloqueo = new Date(Date.now() + 6 * 60_000 + 7000).toISOString();
  for (const l of ["L1", "L2"]) assert.equal((await admin("actualizar", { liga: l })).status, 200);
  for (let i = 0; i < 130 && telegram.mensajes.length < 2; i++) await new Promise((x) => setTimeout(x, 200));
  assert.deepEqual(telegram.mensajes.map((m) => m.text.split("\n")[0]).sort(), ["La oficina", "Los amigos"]);
  bloqueo = FUTURO;
  for (const l of ["L1", "L2"]) assert.equal((await admin("actualizar", { liga: l })).status, 200);

  assert.equal((await admin("liga/quitar", { id: "L1" })).status, 400); // es la principal
  assert.equal((await admin("liga/quitar", { id: "L2" })).status, 200);
  assert.equal((await leer("/liga?liga=L2")).status, 404);
  assert.equal((await liga()).status, 200);
});

test("otro origen no recibe permiso CORS", async () => {
  assert.equal((await liga(READ, "https://otro.example")).headers.get("access-control-allow-origin"), null);
});

test("un 401 inesperado renueva una vez y sigue, también desde el cron", async () => {
  falso.valido = "revocado";
  const antes = falso.renovaciones;
  assert.equal((await fetch(`${base}/__scheduled?cron=*+*+*+*+*`)).status, 200);
  assert.equal(falso.renovaciones, antes + 1);
  assert.equal((await admin("estado")).datos.ultimoError, null);
});

test("si falla una plantilla se conservan los datos anteriores, con aviso", async () => {
  const antes = await (await liga()).json();
  falso.romper = { ruta: `${C}/leagues/L1/teams/T2`, status: 500 };
  assert.equal((await admin("actualizar")).status, 500);
  const luego = await (await liga()).json();
  assert.equal(luego.actualizadoEn, antes.actualizadoEn);
  assert.equal(luego.jugadores.length, 2);
  assert.match(luego.aviso, /500/);
});

test("tras un 403 deja de llamar a LaLiga", async () => {
  falso.romper = { ruta: `${C}/leagues/L1/standing`, status: 403 };
  assert.equal((await admin("actualizar")).status, 502);
  const n = falso.peticiones;
  assert.equal((await admin("actualizar")).status, 503);
  assert.equal(falso.peticiones, n);
  falso.romper = null;
});

test("solo hace lecturas, y desconectar borra todo", async () => {
  assert.deepEqual([...falso.metodos], ["GET"]);
  assert.equal((await admin("desconectar")).status, 200);
  assert.equal((await admin("estado")).datos.conectado, false);
  assert.equal((await liga()).status, 503);
});

test("amigos: invitación de un uso, cuenta propia y nada en común con la principal", async () => {
  const cuenta = async (ruta, clave, cuerpo = {}) => {
    const res = await fetch(`${base}/${ruta}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, Origin: ORIGEN, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    return { status: res.status, origen: res.headers.get("access-control-allow-origin"), ...(await res.json()) };
  };
  const leer = (ruta, clave) => fetch(`${base}${ruta}`, { headers: { Authorization: `Bearer ${clave}`, Origin: ORIGEN } });
  const entrar = async (iniciar, terminar) => {
    const state = new URL((await iniciar()).datos.url).searchParams.get("state");
    return terminar(`authredirect://com.lfp.laligafantasy/?state=${state}&code=bueno`);
  };
  // La principal, conectada a L1 y con el bot.
  await entrar(() => admin("login/iniciar"), (direccion) => admin("login/terminar", { direccion }));
  await admin("liga", { id: "L1" });
  assert.equal((await admin("actualizar")).status, 200);
  telegram.updates = [{ message: { chat: { id: 7, type: "private", first_name: "Yo" }, text: "hola" } }];
  assert.equal((await admin("avisos", { token: TOKEN })).status, 200);

  const invitar = async (nombre) => (await admin("amigos/invitar", { nombre })).datos.url.split("#invitacion=")[1];
  assert.equal((await admin("amigos/invitar", { nombre: "x" }, READ)).status, 401);
  const invitacion = await invitar("Marta");
  // Dos a la vez: solo entra una.
  const altas = await Promise.all([cuenta("alta", "", { invitacion }), cuenta("alta", "", { invitacion })]);
  assert.deepEqual(altas.map((a) => a.status).sort(), [200, 400]);
  const { clave, nombre } = altas.find((a) => a.status === 200).datos;
  assert.equal(nombre, "Marta");
  assert.equal((await cuenta("alta", "", { invitacion: clave })).status, 400);

  // Con su clave no ve nada de la principal, y ninguna otra clave gestiona su cuenta.
  assert.equal((await leer("/liga", clave)).status, 503);
  assert.deepEqual(await (await leer("/ligas", clave)).json(), []);
  assert.equal((await leer("/mercado", clave)).status, 503);
  assert.equal((await leer("/liga?liga=L1", clave)).status, 404);
  assert.equal((await admin("estado", {}, clave)).status, 401);
  for (const mala of [READ, ADMIN, "", invitacion, clave.replace(/.$/, (c) => (c === "0" ? "1" : "0"))]) {
    assert.equal((await cuenta("cuenta/estado", mala)).status, 401);
  }

  const e = await cuenta("cuenta/estado", clave);
  assert.deepEqual([e.origen, e.datos.nombre, e.datos.conectado], [ORIGEN, "Marta", false]);
  falso.otras.add(falso.valido); // la de la principal sigue abierta
  const fin = await entrar(() => cuenta("cuenta/login/iniciar", clave), (direccion) => cuenta("cuenta/login/terminar", clave, { direccion }));
  assert.equal(fin.status, 200);
  for (const id of ["L2", "L1"]) assert.equal((await cuenta("cuenta/liga", clave, { id })).status, 200);
  assert.equal((await cuenta("cuenta/actualizar", clave, { liga: "L2" })).status, 200);
  assert.equal((await (await leer("/liga", clave)).json()).liga, "La oficina");
  assert.equal((await (await liga()).json()).liga, "Los amigos");
  assert.deepEqual((await (await leer("/ligas", clave)).json()).map((l) => [l.id, l.premios]), [["L2", false], ["L1", true]]);
  assert.deepEqual((await (await leer("/ligas", READ)).json()).map((l) => [l.id, l.premios]), [["L1", true]]);
  // Pedirlo otra vez enseguida no vuelve a llamar a LaLiga.
  const antes = falso.peticiones;
  assert.equal((await cuenta("cuenta/actualizar", clave, { liga: "L2" })).status, 200);
  assert.equal(falso.peticiones, antes);

  // Desde la web, cada uno actualiza solo lo suyo y con la clave con la que lo ve.
  const pedido = await cuenta("actualizar", clave, { liga: "L1" });
  assert.deepEqual([pedido.status, pedido.origen], [200, ORIGEN]);
  assert.ok(falso.peticiones > antes);
  assert.equal(pedido.actualizadoEn, (await (await leer("/liga?liga=L1", clave)).json()).actualizadoEn);
  const trasPedir = falso.peticiones;
  assert.equal((await cuenta("actualizar", clave, { liga: "L1" })).actualizadoEn, pedido.actualizadoEn);
  assert.equal((await cuenta("actualizar", READ)).actualizadoEn, (await (await liga()).json()).actualizadoEn);
  for (const mala of [ADMIN, "", "x"]) assert.equal((await cuenta("actualizar", mala)).status, 401);
  assert.equal((await cuenta("actualizar", clave, { liga: "L9" })).status, 409);
  assert.equal(falso.peticiones, trasPedir);

  // Avisos con el bot compartido, a su propio chat.
  const { url } = (await cuenta("cuenta/avisos/iniciar", clave)).datos;
  assert.match(url, /^https:\/\/t\.me\/robos_bot\?start=/);
  assert.equal((await cuenta("cuenta/avisos/terminar", clave)).status, 409);
  telegram.updates.push({ message: { chat: { id: 55, type: "private", first_name: "Marta" }, text: `/start ${url.split("=")[1]}` } });
  assert.equal((await cuenta("cuenta/avisos/terminar", clave)).datos.nombre, "Marta");
  assert.equal(telegram.mensajes.at(-1).chat_id, 55);
  assert.ok(!JSON.stringify(await cuenta("cuenta/estado", clave)).includes(TOKEN));

  // Quien invita sabe si funciona, pero no qué ligas ni qué saldo tiene.
  const { datos: amigos } = await admin("amigos");
  assert.deepEqual(Object.keys(amigos[0]).sort(), ["aceptada", "conectado", "creadaEn", "id", "nombre", "ultimaActualizacion"]);
  assert.equal(amigos[0].conectado, true);

  // El repaso de cada media hora también le llega.
  const de = async () => (await (await leer("/liga", clave)).json()).actualizadoEn;
  const previa = await de();
  assert.equal((await fetch(`${base}/__scheduled?cron=*+*+*+*+*`)).status, 200);
  assert.ok((await de()) > previa);

  // Puede quitar la primera liga: en su cuenta ninguna es pública.
  assert.equal((await cuenta("cuenta/liga/quitar", clave, { id: "L2" })).status, 200);
  assert.equal((await cuenta("cuenta/borrar", clave)).status, 200);
  assert.equal((await leer("/ligas", clave)).status, 401);
  assert.deepEqual((await admin("amigos")).datos, []);
  assert.equal((await liga()).status, 200);
  const otra = (await cuenta("alta", "", { invitacion: await invitar("Leo") })).datos.clave;
  assert.equal((await admin("amigos/quitar", { id: otra.split(".")[1] })).status, 200);
  assert.equal((await cuenta("cuenta/estado", otra)).status, 401);
});

test("enlace de una liga: solo esa liga, y nada privado de quien la conectó", async () => {
  const pedir = async (ruta, clave, cuerpo) => {
    const res = await fetch(`${base}${ruta}`, {
      method: cuerpo ? "POST" : "GET",
      headers: { Authorization: `Bearer ${clave}`, Origin: ORIGEN, ...(cuerpo && { "Content-Type": "application/json" }) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    return { status: res.status, texto: await res.text() };
  };
  const claveDe = (url) => {
    assert.match(url, /\/cuenta#liga=grupo\.[0-9a-f]{16}\.[0-9a-f]{48}$/);
    return url.split("#liga=")[1];
  };
  // Cifras que no salen en ningún otro sitio: si aparecen, se han escapado.
  dinero = 43_219_876;
  assert.equal((await admin("liga", { id: "L2" })).status, 200);
  assert.equal((await admin("saldo", { id: "T1", saldo: "98765432" })).status, 200);
  const leerLiga = async () => (await liga()).json();
  for (let i = 0; i < 8 && !(await leerLiga()).saldos?.completo; i++) assert.equal((await admin("actualizar")).status, 200);
  assert.equal((await admin("actualizar")).status, 200);
  const mia = await leerLiga();
  assert.equal(mia.miEquipo.saldo, dinero);
  assert.ok(JSON.stringify(mia).includes("98765432"));

  assert.equal((await admin("compartir", { liga: "L1" }, READ)).status, 401);
  assert.equal((await admin("compartir", { liga: "L9" })).status, 400);
  const { url } = (await admin("compartir", { liga: "L1" })).datos;
  const clave = claveDe(url);
  // Pedirlo otra vez da el mismo: el que ya se repartió sigue valiendo.
  assert.equal((await admin("compartir", { liga: "L1" })).datos.url, url);
  assert.deepEqual((await admin("enlaces")).datos, { L1: url });

  const r = await pedir("/liga", clave);
  assert.equal(r.status, 200);
  const suya = JSON.parse(r.texto);
  assert.equal(suya.liga, "Los amigos");
  assert.equal(suya.miEquipo, null);
  assert.deepEqual([suya.saldos.control, suya.saldos.sinPartida, suya.saldos.cobroVisto], [null, undefined, undefined]);
  // El de quien la conectó sale estimado, como el de cualquiera.
  assert.deepEqual(suya.saldos.equipos.map((e) => [e.equipoId, e.partida, typeof e.probable.medio]).sort(), [["T1", null, "number"], ["T2", null, "number"]]);
  assert.deepEqual(suya.jugadores, mia.jugadores);
  for (const ruta of ["/liga", "/operaciones", "/alineaciones", "/mercado", "/ligas"]) {
    const { status, texto } = await pedir(ruta, clave);
    assert.equal(status, 200, ruta);
    for (const privado of ["43219876", "98765432", "43218676", "ofertas", "disponible", "777"]) assert.ok(!texto.includes(privado), `${ruta} enseña ${privado}`);
  }

  // Solo esa liga, y nada de la cuenta.
  assert.deepEqual(JSON.parse((await pedir("/ligas", clave)).texto), [{ id: "L1", nombre: "Los amigos", premios: true }]);
  for (const ruta of ["/liga?liga=L2", "/mercado?liga=L2", "/operaciones?liga=L2", "/alineaciones?liga=L2"]) assert.equal((await pedir(ruta, clave)).status, 404);
  assert.equal((await pedir("/analisis", clave)).status, 403);
  for (const ruta of ["estado", "ligas", "compartir", "borrar"]) assert.equal((await pedir(`/cuenta/${ruta}`, clave, { liga: "L1" })).status, 401);
  assert.equal((await admin("estado", {}, clave)).status, 401);
  assert.equal((await pedir("/liga", clave.replace(/.$/, (c) => (c === "0" ? "1" : "0")))).status, 401);

  // Actualizar vale, pero ni toca otras ligas ni repite lo de hace un momento.
  const antes = falso.peticiones;
  assert.equal((await pedir("/actualizar", clave, { liga: "L2" })).status, 200);
  assert.equal(falso.peticiones, antes);

  // Cambiarlo anula el anterior, y quitarlo, el nuevo.
  const nueva = claveDe((await admin("compartir", { liga: "L1", nuevo: "si" })).datos.url);
  assert.equal((await pedir("/liga", clave)).status, 401);
  assert.equal((await pedir("/liga", nueva)).status, 200);
  const otra = claveDe((await admin("compartir", { liga: "L2" })).datos.url);
  assert.equal((await admin("compartir/quitar", { liga: "" })).status, 200);
  assert.equal((await pedir("/liga", nueva)).status, 200);
  assert.equal((await admin("compartir/quitar", { liga: "L1" })).status, 200);
  assert.equal((await pedir("/liga", nueva)).status, 401);
  // Al dejar de seguir la liga, su enlace tampoco vale.
  assert.notEqual((await pedir("/liga", otra)).status, 401);
  assert.equal((await admin("liga/quitar", { id: "L2" })).status, 200);
  assert.equal((await pedir("/liga", otra)).status, 401);
});

test("un amigo también comparte sus ligas, y al borrarse se acaba", async () => {
  const cuenta = async (ruta, clave, cuerpo = {}) => {
    const res = await fetch(`${base}/${ruta}`, { method: "POST", headers: { Authorization: `Bearer ${clave}`, Origin: ORIGEN }, body: JSON.stringify(cuerpo) });
    return { status: res.status, ...(await res.json()) };
  };
  const leer = (clave) => fetch(`${base}/liga`, { headers: { Authorization: `Bearer ${clave}`, Origin: ORIGEN } });
  const invitacion = (await admin("amigos/invitar", { nombre: "Eva" })).datos.url.split("#invitacion=")[1];
  const { clave } = (await cuenta("alta", "", { invitacion })).datos;
  falso.otras.add(falso.valido);
  const state = new URL((await cuenta("cuenta/login/iniciar", clave)).datos.url).searchParams.get("state");
  assert.equal((await cuenta("cuenta/login/terminar", clave, { direccion: `authredirect://com.lfp.laligafantasy/?state=${state}&code=bueno` })).status, 200);
  assert.equal((await cuenta("cuenta/compartir", clave, { liga: "L2" })).status, 400); // aún no la sigue
  assert.equal((await cuenta("cuenta/liga", clave, { id: "L2" })).status, 200);
  assert.equal((await cuenta("cuenta/actualizar", clave, { liga: "L2" })).status, 200);
  const { url } = (await cuenta("cuenta/compartir", clave, { liga: "L2" })).datos;
  assert.deepEqual((await cuenta("cuenta/estado", clave)).datos.enlaces, { L2: url });
  assert.deepEqual((await admin("enlaces")).datos, {}); // los suyos no salen en /admin
  const grupo = url.split("#liga=")[1];
  const vista = await (await leer(grupo)).json();
  assert.deepEqual([vista.liga, vista.miEquipo], ["La oficina", null]);
  assert.equal((await cuenta("cuenta/borrar", clave)).status, 200);
  assert.equal((await leer(grupo)).status, 401);
});
