import { DurableObject } from "cloudflare:workers";
import { clubesQueAbren, estimarJornada, jornadaProxima, type Estimacion, type Estimaciones } from "../../lib/alineacion.ts";
import type { FicheroAlineaciones, Partidos } from "../../lib/inteligencia.ts";
import { soloSeguros, type Proyecciones } from "../../lib/robos.ts";
import { PAGINA_ADMIN } from "./admin.ts";
import { ANTELACION, aperturas, buscarChat, chatDelCodigo, enlaceBot, enviar, defensasListas, mensajeDefensas, mensajeRobos, robosListos, type TelegramGuardado } from "./alertas.ts";
import { conConfirmados, confirmar, mensajeOnces, proximaMirada, tocaRecordar, type Confirmados, type OncesMirados } from "./onces.ts";
import { leerPagina } from "../../lib/onces.ts";
import { partir, type Amigo, type Registro } from "./registro.ts";
import { calcularPremios, type Premios } from "./premios.ts";
import { estimarProbables } from "./estimacion.ts";
import { RECOMPENSAS, analizar, blindajesDe, rapidezDe, detectarSubidas, estimarSaldos, operacionesDe, ponerClausulas, soloPagadas, ponerPlantillas, ponerValores, plantillasIniciales, type Inicial, type Jornada, type Movimiento, type Operaciones, type Partida, type Recompensa, type Saldos, type Subida, type ValoresDiarios } from "./saldos.ts";
import {
  ErrorLaLiga,
  RUTAS,
  canjearCodigo,
  crearLogin,
  equipoPropio,
  fichasConOferta,
  extraerCodigo,
  jornadasCerradas,
  leer,
  normalizarActividad,
  funcionesPremium,
  esPremium,
  normalizarRecompensa,
  normalizarClasificacion,
  normalizarDinero,
  normalizarJornada,
  normalizarLigas,
  normalizarMaestro,
  normalizarMercado,
  normalizarOfertas,
  normalizarPujas,
  normalizarPlantilla,
  normalizarEntrenadores,
  normalizarSemana,
  renovar,
  usuariosDe,
  type Bases,
  type DatosLiga,
  type Entrenador,
  type Estado,
  type LigaElegida,
  type MiEquipo,
  type Oferta,
  type FichaMaestra,
  type JugadorLiga,
  type LoginPendiente,
  type MercadoPublico,
  type PuntosJornada,
  type Semana,
  type Sesion,
} from "./laliga.ts";

export { Registro } from "./registro.ts";

export interface Env {
  LIGA: DurableObjectNamespace<Liga>;
  REGISTRO: DurableObjectNamespace<Registro>;
  ADMIN_KEY?: string;
  READ_KEY?: string;
  ORIGENES: string;
  /** valores.json publicado con la web; partidos.json está al lado. */
  VALORES_URL: string;
  /** Alineaciones probables, que se actualizan por su cuenta. */
  ALINEACIONES_URL: string;
  /** Solo para las pruebas: apuntan a un servidor falso. */
  API_BASE?: string;
  LOGIN_BASE?: string;
  TELEGRAM_BASE?: string;
  ONCES_BASE?: string;
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const LOGIN_TTL = 15 * MINUTO;
const MAESTRO_TTL = 6 * HORA;
const PAUSA_BLOQUEO = 6 * HORA;
const PAUSA_ENTRE_PLANTILLAS = 300;
const LARGO_MINIMO_CLAVE = 16;
/**
 * El historial se baja a trozos: el plan gratuito de Cloudflare limita las
 * peticiones de cada ejecución. Una liga grande tarda varias actualizaciones.
 */
const PAGINAS_POR_VEZ = 8;
/** El fichero se publica una vez al día: no hace falta pedirlo más a menudo. */
const RELEER_VALORES = 3 * HORA;

const AVISOS_ACTIVADOS =
  "✅ Avisos activados. Te escribiré unos 5 minutos antes de que se abra la cláusula de un jugador rentable que puedas pagar, o la de uno tuyo que te puedan quitar. " +
  "También cuando salgan los onces oficiales del primer partido de cada jornada.";
/** Desde cuándo se guarda la estimación de la próxima jornada. Se rehace en cada repaso hasta que empieza. */
const ESTIMAR_ANTES = 24 * HORA;
/** Una jornada cerrada aún puede cambiar (partidos aplazados, correcciones). */
const RELEER_JORNADA = 24 * HORA;
/** Con menos días seguidos, unos pocos cobros no dicen cada cuánto se cobra. */
const DIAS_PARA_MEDIR = 5;

type JornadasGuardadas = Record<number, { leidaEn: number; filas: PuntosJornada[] }>;
type Tablon = {
  movimientos: Movimiento[];
  /** true si se llegó al principio y no quedan huecos. */
  completo: boolean;
  /** Primera página sin leer, mientras no está completo. */
  siguiente: number;
};

/** Cada liga son unas 17 lecturas cada media hora: con muchas, LaLiga podría bloquear la cuenta. */
const MAX_LIGAS = 5;
const MAX_LIGAS_AMIGO = 2;
/** Desde la web no se pueden pedir datos nuevos sin parar. */
const DESCANSO_WEB = 2 * MINUTO;
/** Con el enlace de una liga lo puede pedir mucha gente, y todo sale de la misma cuenta. */
const DESCANSO_GRUPO = 10 * MINUTO;
/** Cuentas que se actualizan a la vez en cada repaso. */
const CUENTAS_A_LA_VEZ = 3;
/** Cambios del saldo propio que se guardan: de sobra para una temporada. */
const MAX_SALDOS_REALES = 3000;
/** Lo que se guarda de cada liga; lo demás (sesión, avisos, fichas) es común. */
const CLAVES_LIGA = [
  "datos", "saldosGrupo", "jornadas", "tablon", "usuarios", "subidas", "subidasPagadas", "partidas", "saldosReales", "premium", "aperturasEn", "iniciales", "revisadoHasta", "ultimoError", "estimaciones",
] as const;
type ClaveLiga = (typeof CLAVES_LIGA)[number];
type Resultado<T> = { ok: true; datos: T } | { ok: false; status: number; error: string };

/** Las vistas hasta ahora. Las guardadas con el nombre antiguo incluyen algunas que nadie pagó. */
const subidasDe = (kv: { get<T>(clave: ClaveLiga): T | undefined }) =>
  kv.get<Subida[]>("subidasPagadas") ?? soloPagadas(kv.get<Subida[]>("subidas") ?? []);

/**
 * Único dueño de la sesión y de los datos de una cuenta de LaLiga. Al ser un solo objeto, dos
 * renovaciones no pueden pisarse y gastar dos veces el mismo refresh token.
 */
export class Liga extends DurableObject<Env> {
  private renovando: Promise<Sesion> | null = null;
  private actualizando = new Map<string, Promise<Resultado<null>>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Antes solo se seguía una liga y sus datos no llevaban el id delante.
    const unica = this.kv.get<LigaElegida>("liga");
    if (!unica) return;
    ctx.storage.transactionSync(() => {
      const suya = this.de(unica.id);
      for (const clave of CLAVES_LIGA) {
        const valor = this.kv.get(clave);
        if (valor !== undefined) suya.put(clave, valor);
        this.kv.delete(clave);
      }
      this.kv.put("ligas", [unica]);
      this.kv.delete("liga");
    });
  }

  /** Lo guardado de una liga. */
  private de(id: string) {
    const kv = this.kv;
    return {
      get: <T>(clave: ClaveLiga) => kv.get<T>(`${id}/${clave}`),
      put: (clave: ClaveLiga, valor: unknown) => kv.put(`${id}/${clave}`, valor),
      delete: (clave: ClaveLiga) => kv.delete(`${id}/${clave}`),
    };
  }

  /** Marca la cuenta como de un amigo. Se conserva al desconectar. */
  invitar(): void {
    this.kv.put("amigo", true);
  }

  private get esAmigo(): boolean {
    return this.kv.get<boolean>("amigo") ?? false;
  }

  /** Ligas que se siguen; la primera es la principal. */
  seguidas(): LigaElegida[] {
    return this.kv.get<LigaElegida[]>("ligas") ?? [];
  }

  /** Sin id, la principal; null si no se sigue. */
  private buscar(id: string): LigaElegida | null {
    const ligas = this.seguidas();
    return (id ? ligas.find((l) => l.id === id) : ligas[0]) ?? null;
  }

  private get bases(): Bases {
    return {
      api: this.env.API_BASE ?? "https://fantasy-api.llt-services.com",
      login: this.env.LOGIN_BASE ?? "https://login.laliga.es",
    };
  }

  private get kv() {
    return this.ctx.storage.kv;
  }

  estado(): Estado {
    const pausa = this.kv.get<number>("pausaHasta") ?? 0;
    const ligas = this.seguidas().map((l) => ({
      ...l,
      ultimaActualizacion: this.de(l.id).get<DatosLiga>("datos")?.actualizadoEn ?? null,
      ultimoError: this.de(l.id).get<string>("ultimoError") ?? null,
    }));
    return {
      conectado: this.kv.get("sesion") !== undefined,
      loginCaducado: this.kv.get<boolean>("loginCaducado") ?? false,
      ligas,
      ultimoError: this.kv.get<string>("ultimoError") ?? ligas.find((l) => l.ultimoError)?.ultimoError ?? null,
      enPausaHasta: pausa > Date.now() ? new Date(pausa).toISOString() : null,
      avisos: this.kv.get<TelegramGuardado>("telegram")?.nombre ?? null,
      ultimoFalloAviso: this.kv.get<string>("falloAviso") ?? null,
    };
  }

  datos(id: string): { datos: DatosLiga; aviso: string | null } | null {
    const liga = this.buscar(id);
    const datos = liga && this.de(liga.id).get<DatosLiga>("datos");
    if (!datos) return null;
    return { datos, aviso: this.de(liga.id).get<string>("ultimoError") ?? this.kv.get<string>("ultimoError") ?? null };
  }

  /**
   * Lo que ve quien entra con el enlace de la liga: ni el saldo real, ni las pujas, ni las ofertas
   * de esta cuenta. Se eligen los campos uno a uno para que lo que se añada no salga sin querer.
   */
  datosGrupo(id: string): { datos: DatosLiga; aviso: string | null } | null {
    const r = this.datos(id);
    if (!r) return null;
    const { liga, actualizadoEn, semana, equipos, jugadores, mercado, blindajes, rapidez, masFormaciones, funciones, entrenadores } = r.datos;
    const saldos = this.de(id).get<Saldos>("saldosGrupo") ?? null;
    return { datos: { liga, actualizadoEn, semana, equipos, jugadores, mercado, miEquipo: null, saldos, blindajes, rapidez, masFormaciones, funciones, entrenadores }, aviso: r.aviso };
  }

  operaciones(id: string): Operaciones | null {
    const liga = this.buscar(id);
    if (!liga) return null;
    const kv = this.de(liga.id);
    const tablon = kv.get<Tablon>("tablon");
    const usuarios = kv.get<Record<string, string>>("usuarios");
    if (!tablon || !usuarios) return null;
    const jornadas = Object.entries(kv.get<JornadasGuardadas>("jornadas") ?? {}).map(
      ([n, { filas }]) => [n, Object.fromEntries(filas.map((f) => [f.equipoId, f.puntos]))]
    );
    return {
      completo: tablon.completo,
      movimientos: operacionesDe(tablon.movimientos, usuarios),
      jornadas: Object.fromEntries(jornadas),
    };
  }

  /** Lo que se estimó antes de cada jornada y lo que sumó cada equipo. No lleva nada de la cuenta. */
  estimaciones(id: string): Estimaciones | null {
    const liga = this.buscar(id);
    if (!liga) return null;
    const kv = this.de(liga.id);
    const estimaciones = Object.values(kv.get<Record<number, Estimacion>>("estimaciones") ?? {});
    const jornadas = kv.get<JornadasGuardadas>("jornadas") ?? {};
    const reales = estimaciones.flatMap(({ jornada }) =>
      jornadas[jornada] ? [[jornada, Object.fromEntries(jornadas[jornada].filas.map((f) => [f.equipoId, f.puntos]))]] : []
    );
    return { estimaciones, reales: Object.fromEntries(reales) };
  }

  /** Todo lo que usa la estimación de saldos, sin nombres de mánagers, para poder probarla fuera. */
  analisis(id: string) {
    const liga = this.buscar(id);
    if (!liga) return null;
    const kv = this.de(liga.id);
    const datos = kv.get<DatosLiga>("datos");
    const tablon = kv.get<Tablon>("tablon");
    if (!datos || !tablon) return null;
    return {
      actualizadoEn: datos.actualizadoEn,
      ...tablon,
      usuarios: kv.get<Record<string, string>>("usuarios") ?? {},
      equipos: datos.equipos.map(({ id, puntos, valor }) => ({ id, puntos, valor })),
      jugadores: datos.jugadores.map(({ id, equipoId, valor, clausula, bloqueadaHasta }) => ({ id, equipoId, valor, clausula, bloqueadaHasta })),
      miEquipo: datos.miEquipo,
      saldos: datos.saldos,
      subidas: subidasDe(kv),
      partidas: kv.get<Record<string, Partida>>("partidas") ?? {},
      saldosReales: kv.get<Partida[]>("saldosReales") ?? [],
      jornadas: kv.get<JornadasGuardadas>("jornadas") ?? {},
      inicios: this.kv.get<{ fechas: Record<string, string> }>("inicios")?.fechas ?? {},
      iniciales: kv.get<Inicial[]>("iniciales") ?? [],
    };
  }

  async iniciarLogin(): Promise<Resultado<{ url: string }>> {
    const { url, pendiente } = await crearLogin(this.bases, Date.now());
    this.kv.put("pendiente", pendiente);
    return { ok: true, datos: { url } };
  }

  async terminarLogin(pegado: string): Promise<Resultado<null>> {
    return this.intentar(async () => {
      const pendiente = this.kv.get<LoginPendiente>("pendiente");
      if (!pendiente || Date.now() - pendiente.creadoEn > LOGIN_TTL) {
        throw new ErrorLaLiga(400, "El login ha caducado: empieza de nuevo.");
      }
      const code = extraerCodigo(pegado, pendiente.state);
      this.kv.delete("pendiente"); // el código solo sirve una vez
      const sesion = await canjearCodigo(this.bases, code, pendiente.verifier, Date.now());
      this.kv.put("sesion", sesion);
      this.kv.delete("loginCaducado");
      this.kv.delete("ultimoError");
      this.kv.delete("pausaHasta");
      return null;
    });
  }

  async ligas(): Promise<Resultado<LigaElegida[]>> {
    return this.intentar(async () => normalizarLigas(await this.leerConSesion(RUTAS.ligas)));
  }

  async anadirLiga(id: string): Promise<Resultado<null>> {
    const ligas = await this.ligas();
    if (!ligas.ok) return ligas;
    const liga = ligas.datos.find((l) => l.id === id);
    if (!liga) return { ok: false, status: 400, error: "Esa liga no es de esta cuenta." };
    const seguidas = this.seguidas();
    if (seguidas.some((l) => l.id === id)) return { ok: true, datos: null };
    const tope = this.esAmigo ? MAX_LIGAS_AMIGO : MAX_LIGAS;
    if (seguidas.length >= tope) {
      return { ok: false, status: 400, error: `Se pueden seguir ${tope} ligas como mucho.` };
    }
    this.kv.put("ligas", [...seguidas, liga]);
    return { ok: true, datos: null };
  }

  /** Deja de seguir una liga y borra lo guardado de ella. */
  async quitarLiga(id: string): Promise<Resultado<null>> {
    const seguidas = this.seguidas();
    if (!seguidas.some((l) => l.id === id)) return { ok: false, status: 400, error: "Esa liga no se está siguiendo." };
    // Si no, la siguiente pasaría a ser la principal y quedaría a la vista sin clave.
    if (!this.esAmigo && seguidas[0].id === id && seguidas.length > 1) {
      return { ok: false, status: 400, error: "Es la liga principal: quita antes las demás." };
    }
    this.kv.put("ligas", seguidas.filter((l) => l.id !== id));
    for (const clave of CLAVES_LIGA) this.de(id).delete(clave);
    await this.programarAviso();
    return { ok: true, datos: null };
  }

  /** Borra la sesión y los datos guardados. */
  async desconectar(): Promise<void> {
    const amigo = this.esAmigo;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (amigo) this.invitar();
  }

  /** Lo que se pide a mano desde la web: con datos de hace un momento no se repite. */
  async actualizarSiToca(id: string, descanso = DESCANSO_WEB): Promise<Resultado<null>> {
    const datos = this.datos(id)?.datos;
    if (datos && Date.now() - Date.parse(datos.actualizadoEn) < descanso) return { ok: true, datos: null };
    return this.actualizar(id);
  }

  async actualizar(id: string): Promise<Resultado<null>> {
    const liga = this.buscar(id);
    if (!liga) return { ok: false, status: 409, error: "Falta conectar la cuenta y elegir la liga." };
    const enCurso = this.actualizando.get(liga.id);
    if (enCurso) return enCurso;
    const tarea = this.intentar(() => this.descargar(liga), liga.id).finally(() => this.actualizando.delete(liga.id));
    this.actualizando.set(liga.id, tarea);
    return tarea;
  }

  private async descargar(liga: LigaElegida): Promise<null> {
    const kv = this.de(liga.id);
    const maestro = await this.maestro();
    const semana = normalizarSemana(await leer(this.bases, RUTAS.semana, null));
    const clasificacion = await this.leerConSesion(RUTAS.clasificacion(liga.id));
    const equipos = normalizarClasificacion(clasificacion);
    const jugadores: JugadorLiga[] = [];
    const entrenadores: Entrenador[] = [];
    for (const equipo of equipos) {
      await scheduler.wait(PAUSA_ENTRE_PLANTILLAS);
      const plantilla = await this.leerConSesion(RUTAS.plantilla(liga.id, equipo.id));
      jugadores.push(...normalizarPlantilla(plantilla, equipo.id, maestro));
      entrenadores.push(...normalizarEntrenadores(plantilla, equipo.id, maestro));
    }
    let mercadoCrudo: unknown = [];
    const mercado = await this.opcional("el mercado", async () => {
      mercadoCrudo = await this.leerConSesion(RUTAS.mercado(liga.id));
      return normalizarMercado(mercadoCrudo, maestro);
    });
    const miEquipo = await this.leerMiEquipo(clasificacion);
    if (miEquipo) {
      miEquipo.ofertas = mercado && (await this.leerOfertas(liga.id, mercadoCrudo, miEquipo.id));
      miEquipo.pujas = mercado && normalizarPujas(mercadoCrudo);
    }
    const dineroEn = Date.now();
    const jornadas = semana ? await this.leerJornadas(liga.id, semana) : null;
    const tablon = await this.conValores(liga.id, await this.leerTablon(liga.id), jugadores, usuariosDe(clasificacion));
    const recompensas = await this.leerRecompensas();
    const premium = await this.leerPremium(liga.id);
    // Si se ha quitado la liga (o desconectado) mientras tanto, esto ya no vale.
    if (!this.seguidas().some((l) => l.id === liga.id)) return null;
    // Todo o nada: con una plantilla sin leer se conservan los datos anteriores.
    const ahora = Date.now();
    const previos = kv.get<DatosLiga>("datos");
    const subidas = [
      ...subidasDe(kv),
      ...detectarSubidas(previos?.jugadores ?? [], jugadores, ahora, previos ? Date.parse(previos.actualizadoEn) : undefined),
    ];
    const usuarios = usuariosDe(clasificacion);
    if (previos) {
      tablon.movimientos = ponerClausulas(
        tablon.movimientos, previos.jugadores, Date.parse(previos.actualizadoEn), usuarios
      );
    }
    // El saldo propio de la primera vez queda fijo: estimar desde él y comparar con el
    // real de cada momento dice si el seguimiento funciona.
    const partidas = { ...kv.get<Record<string, Partida>>("partidas") };
    if (miEquipo?.saldo != null) partidas[miEquipo.id] ??= { saldo: miEquipo.saldo, en: dineroEn };
    // Con el saldo real de cada momento se puede comprobar después qué señales delatan un negativo.
    const saldosReales = kv.get<Partida[]>("saldosReales") ?? (miEquipo && partidas[miEquipo.id] ? [partidas[miEquipo.id]] : []);
    if (miEquipo?.saldo != null && saldosReales.at(-1)?.saldo !== miEquipo.saldo) saldosReales.push({ saldo: miEquipo.saldo, en: dineroEn });
    const base = {
      ...tablon,
      usuarios,
      jugadores,
      subidas,
      propio: miEquipo?.saldo != null ? { equipoId: miEquipo.id, saldo: miEquipo.saldo } : null,
      jornadas: await this.jornadasEmpezadas(jornadas ?? {}, ahora),
      recompensas,
      esPremium: premium.si,
      // Las guardadas antes de saber con qué cláusula empiezan no sirven.
      iniciales: kv.get<Inicial[]>("iniciales")?.filter((i) => i.clausula),
      vigilada: miEquipo ? partidas[miEquipo.id]?.en : undefined,
      ahora,
    };
    const { saldos, paraGrupo } = this.saldos(base, partidas);
    const conSaldos = Object.keys(usuarios).length === equipos.length;
    const datos: DatosLiga = {
      liga: liga.nombre,
      actualizadoEn: new Date().toISOString(),
      semana,
      equipos,
      jugadores,
      mercado,
      miEquipo,
      saldos: conSaldos ? saldos : null,
      blindajes: blindajesDe(base),
      rapidez: rapidezDe(base),
      masFormaciones: premium.funciones?.formaciones ?? null,
      funciones: premium.funciones,
      entrenadores,
    };
    kv.put("datos", datos);
    await this.estimar(liga.id, datos);
    kv.put("saldosGrupo", conSaldos ? paraGrupo : null);
    kv.put("tablon", tablon);
    kv.put("usuarios", usuarios);
    kv.put("subidasPagadas", subidas);
    kv.delete("subidas");
    kv.put("partidas", partidas);
    kv.put("saldosReales", saldosReales.slice(-MAX_SALDOS_REALES));
    if (jornadas) kv.put("jornadas", jornadas);
    kv.delete("ultimoError");
    this.kv.delete("ultimoError");
    this.kv.delete("avisadoCaducado");
    await this.programarAviso();
    return null;
  }

  private get telegramBase() {
    return this.env.TELEGRAM_BASE ?? "https://api.telegram.org";
  }

  /** Conecta el bot y manda un mensaje de prueba; sin token, quita los avisos. */
  async activarAvisos(token: string): Promise<Resultado<{ nombre: string } | null>> {
    if (!token) {
      this.kv.delete("telegram");
      this.kv.delete("falloAviso");
      await this.ctx.storage.deleteAlarm();
      return { ok: true, datos: null };
    }
    try {
      const t = await buscarChat(this.telegramBase, token);
      await enviar(this.telegramBase, t, AVISOS_ACTIVADOS);
      this.kv.put("telegram", t);
      this.kv.delete("falloAviso");
      this.kv.delete("onces");
      await this.programarAviso();
      return { ok: true, datos: { nombre: t.nombre } };
    } catch (e) {
      return { ok: false, status: 400, error: e instanceof Error ? e.message : "No se pudo activar." };
    }
  }

  tokenBot(): string | null {
    return this.kv.get<TelegramGuardado>("telegram")?.token ?? null;
  }

  private tokenCompartido() {
    return this.env.LIGA.getByName(PRINCIPAL).tokenBot();
  }

  /** Para los amigos: un enlace que abre el bot compartido con un código suyo. */
  async iniciarAvisos(): Promise<Resultado<{ url: string }>> {
    const token = await this.tokenCompartido();
    if (!token) return { ok: false, status: 409, error: "Quien te invitó aún no ha activado el bot de avisos." };
    try {
      const codigo = crypto.randomUUID().replaceAll("-", "");
      const url = await enlaceBot(this.telegramBase, token, codigo);
      this.kv.put("codigoAvisos", codigo);
      return { ok: true, datos: { url } };
    } catch (e) {
      return { ok: false, status: 502, error: e instanceof Error ? e.message : "Telegram no responde." };
    }
  }

  async terminarAvisos(): Promise<Resultado<{ nombre: string }>> {
    const codigo = this.kv.get<string>("codigoAvisos");
    const token = await this.tokenCompartido();
    if (!codigo || !token) return { ok: false, status: 409, error: "Empieza de nuevo: abre antes el bot." };
    try {
      const chat = await chatDelCodigo(this.telegramBase, token, codigo);
      if (!chat) return { ok: false, status: 409, error: "Aún no ha llegado tu mensaje: pulsa Iniciar en el bot y vuelve a probar." };
      await enviar(this.telegramBase, { ...chat, token }, AVISOS_ACTIVADOS);
      this.kv.put("telegram", chat);
      this.kv.delete("onces");
      this.kv.delete("codigoAvisos");
      this.kv.delete("falloAviso");
      await this.programarAviso();
      return { ok: true, datos: { nombre: chat.nombre } };
    } catch (e) {
      return { ok: false, status: 502, error: e instanceof Error ? e.message : "Telegram no responde." };
    }
  }

  /** Cláusulas rivales por abrirse que aún no se han mirado, de cada liga; la primera, delante. */
  private pendientes(): { liga: LigaElegida; abre: number }[] {
    const ahora = Date.now();
    return this.seguidas()
      .flatMap((liga) => {
        const kv = this.de(liga.id);
        const datos = kv.get<DatosLiga>("datos");
        const [proxima] = datos ? aperturas(datos, kv.get<number>("revisadoHasta") ?? 0, ahora) : [];
        return proxima ? [{ liga, abre: proxima.abre }] : [];
      })
      .sort((a, b) => a.abre - b.abre);
  }

  /** Despierta justo antes de la próxima cláusula rival que se abre, sin repetir las ya miradas. */
  private async programarAviso(): Promise<void> {
    const [proxima] = this.kv.get("telegram") ? this.pendientes() : [];
    const onces = this.kv.get("telegram") ? this.proximosOnces() : null;
    const cuando = Math.min(proxima ? proxima.abre - ANTELACION : Infinity, onces ?? Infinity);
    if (cuando < Infinity) await this.ctx.storage.setAlarm(Math.max(Date.now(), cuando));
    else await this.ctx.storage.deleteAlarm();
  }

  /** La próxima jornada, según el último calendario leído. */
  private proximaJornada() {
    const fechas = this.kv.get<{ fechas: Record<string, string> }>("inicios")?.fechas;
    return jornadaProxima(fechas ? { inicios: fechas } : null, Date.now());
  }

  private proximosOnces(): number | null {
    return proximaMirada(this.proximaJornada(), this.kv.get<OncesMirados>("onces"));
  }

  /** partidos.json y las alineaciones probables. */
  private async leerParaOnce(): Promise<[Partidos, FicheroAlineaciones]> {
    const leer = async (url: string | URL) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
    const [partidos, onces] = await Promise.all([leer(new URL("partidos.json", this.env.VALORES_URL)), leer(this.env.ALINEACIONES_URL)]);
    return [partidos as Partidos, onces as FicheroAlineaciones];
  }

  /** Mira si ya son oficiales los onces de los clubes que abren la jornada. */
  private async leerOficiales(partidos: Partidos, onces: FicheroAlineaciones, proxima: { jornada: number; empieza: number }) {
    const clubes = clubesQueAbren(partidos, proxima);
    const confirmados: Confirmados = {};
    const fallos: string[] = [];
    for (const id of clubes) {
      try {
        const { ids, ruta } = onces.clubes[id] ?? {};
        if (!ids || !ruta) throw new Error("falta su página");
        const res = await fetch(`${this.env.ONCES_BASE ?? "https://www.futbolfantasy.com/laliga/equipos"}/${ruta}`, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; alineaciones)" },
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const pagina = leerPagina(await res.text());
        if (pagina.jugadores.length === 0) throw new Error("la página no trae jugadores");
        const once = confirmar(pagina, proxima.jornada, ids);
        if (once) confirmados[id] = once;
      } catch (e) {
        fallos.push(`${partidos.clubes[id].nombre}: ${e instanceof Error ? e.message : "no se pudo leer"}`);
      }
    }
    if (Object.keys(confirmados).length) this.kv.put("oncesConfirmados", { jornada: proxima.jornada, clubes: confirmados });
    return { clubes, confirmados, fallos };
  }

  /** Un solo mensaje con todas las ligas; null si no hay nadie a quien mirar. */
  private textoOnces(partidos: Partidos, onces: FicheroAlineaciones, c: Confirmados): string | null {
    const ligas = this.seguidas();
    const partes = ligas.flatMap((l) => {
      const datos = this.de(l.id).get<DatosLiga>("datos");
      const texto = datos && mensajeOnces(datos, partidos, onces, c, Date.now());
      return texto ? [ligas.length > 1 ? `${datos.liga}\n${texto}` : texto] : [];
    });
    return partes.length ? partes.join("\n\n———\n\n") : null;
  }

  /** Avisa en cuanto los onces son oficiales o, si no hay manera de leerlos, para mirarlos a mano. */
  private async mirarOnces(): Promise<void> {
    const proxima = this.proximaJornada();
    if (!proxima) return;
    const { jornada, empieza } = proxima;
    const guardado = this.kv.get<OncesMirados>("onces");
    const previo = guardado?.jornada === jornada ? guardado : null;
    const apuntar = (x: Partial<OncesMirados>) => this.kv.put("onces", { ...previo, jornada, en: Date.now(), ...x });
    // Se apunta antes: si algo falla, se vuelve a mirar dentro de un rato y no en bucle.
    apuntar({});
    const ultimo = tocaRecordar(empieza, Date.now());
    try {
      const [partidos, onces] = await this.leerParaOnce();
      const { clubes, confirmados } = await this.leerOficiales(partidos, onces, proxima);
      const texto = this.textoOnces(partidos, onces, confirmados);
      const todos = clubes.length > 0 && clubes.every((id) => confirmados[id]);
      if (!texto) return apuntar({ listo: true });
      if (!todos && (!ultimo || previo?.recordado)) return;
      const llego = await this.avisar(async () => texto);
      apuntar({ recordado: previo?.recordado || llego, listo: todos && llego });
    } catch (e) {
      console.warn("No se pudieron mirar los onces:", e instanceof Error ? e.message : e);
      if (!ultimo || previo?.recordado) return;
      const aviso = "⏰ Ya deberían haber salido los onces oficiales del primer partido, pero no he podido leerlos. Compruébalos: https://www.futbolfantasy.com/laliga/posibles-alineaciones";
      apuntar({ recordado: await this.avisar(async () => aviso) });
    }
  }

  /** Manda ahora el aviso de los onces, tal como están, para comprobar que llega. */
  async probarOnces(): Promise<Resultado<{ leidos: number; clubes: number; confirmados: number; fallos: string[] }>> {
    if (!this.kv.get("telegram")) return { ok: false, status: 409, error: "Activa antes los avisos." };
    const proxima = this.proximaJornada();
    if (!proxima) return { ok: false, status: 409, error: "No hay ninguna jornada por empezar." };
    try {
      const [partidos, onces] = await this.leerParaOnce();
      const { clubes, confirmados, fallos } = await this.leerOficiales(partidos, onces, proxima);
      const texto = this.textoOnces(partidos, onces, confirmados) ?? "No tienes a nadie en el primer partido: ese día no te escribiré.";
      if (!(await this.avisar(async () => `🧪 Esto es una prueba.\n\n${texto}`)))
        return { ok: false, status: 502, error: this.kv.get<string>("falloAviso") ?? "No se pudo mandar el mensaje." };
      return { ok: true, datos: { leidos: clubes.length - fallos.length, clubes: clubes.length, confirmados: Object.keys(confirmados).length, fallos } };
    } catch (e) {
      return { ok: false, status: 502, error: `No se pudieron leer los partidos: ${e instanceof Error ? e.message : "fallo desconocido"}.` };
    }
  }

  /**
   * Mira una liga cada vez: si coinciden varias, la siguiente despierta nada más acabar.
   * Así cada una tiene su propio cupo de peticiones de Cloudflare.
   */
  async alarm(): Promise<void> {
    const [proxima] = this.pendientes();
    const hasta = Date.now() + ANTELACION;
    if (!proxima || proxima.abre > hasta) {
      const onces = this.proximosOnces();
      if (onces !== null && onces <= Date.now()) await this.mirarOnces();
      return this.programarAviso();
    }
    const { id } = proxima.liga;
    const kv = this.de(id);
    const desde = kv.get<number>("revisadoHasta") ?? 0;
    // Se marca antes de releer, porque al acabar de releer se programa el siguiente.
    kv.put("revisadoHasta", hasta);
    // Si falla, valen los datos del último repaso, de hace media hora como mucho.
    await this.actualizar(id);
    await this.programarAviso();
    const datos = kv.get<DatosLiga>("datos");
    if (!datos) return;
    const ahora = Date.now();
    const lista = aperturas(datos, desde, ahora).filter((a) => a.abre <= hasta);
    if (lista.length === 0) return;
    const titulo = this.seguidas().length > 1 ? `${datos.liga}\n` : "";
    await this.avisar(async () => {
      const res = await fetch(new URL("proyecciones.json", this.env.VALORES_URL), { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`No se pudieron leer las proyecciones: HTTP ${res.status}.`);
      const proy = soloSeguros((await res.json()) as Proyecciones);
      const robos = robosListos(lista, datos, proy);
      const defensas = defensasListas(lista, datos, proy, ahora);
      const partes = [
        ...(defensas.length ? [mensajeDefensas(defensas, datos, Date.now())] : []),
        ...(robos.length ? [mensajeRobos(robos, datos, Date.now())] : []),
      ];
      return partes.length ? titulo + partes.join("\n\n") : null;
    });
  }

  /** Manda el mensaje con algún reintento: si falla, queda apuntado para /admin. */
  private async avisar(texto: () => Promise<string | null>): Promise<boolean> {
    const guardado = this.kv.get<TelegramGuardado>("telegram");
    if (!guardado) return false;
    for (let i = 1; i <= 3; i++) {
      try {
        const mensaje = await texto();
        const token = guardado.token ?? (await this.tokenCompartido());
        if (!token) throw new Error("El bot de avisos ya no está activado.");
        if (mensaje) await enviar(this.telegramBase, { ...guardado, token }, mensaje);
        this.kv.delete("falloAviso");
        return true;
      } catch (e) {
        this.kv.put("falloAviso", e instanceof Error ? e.message : "Fallo desconocido");
        if (i < 3) await scheduler.wait(i * 5_000);
      }
    }
    return false;
  }

  /** Sin sesión no habría avisos, y nadie se enteraría. */
  async avisarSiCaduco(): Promise<void> {
    if (!this.kv.get("loginCaducado") || this.kv.get("avisadoCaducado")) return;
    const texto = "⚠️ La sesión de LaLiga ha caducado: no habrá más avisos hasta que vuelvas a entrar en la página " +
      (this.esAmigo ? "Cuenta de la web." : "/admin.");
    if (await this.avisar(async () => texto)) this.kv.put("avisadoCaducado", true);
  }

  /** Rivales, con el saldo real que se haya apuntado de cada uno. */
  rivales(ligaId: string): { id: string; nombre: string; partida: Partida | null }[] {
    const liga = this.buscar(ligaId);
    if (!liga) return [];
    const datos = this.de(liga.id).get<DatosLiga>("datos");
    const partidas = this.de(liga.id).get<Record<string, Partida>>("partidas") ?? {};
    return (datos?.equipos ?? [])
      .filter((e) => e.id !== datos?.miEquipo?.id)
      .map((e) => ({ id: e.id, nombre: e.nombre, partida: partidas[e.id] ?? null }));
  }

  /** Apunta el saldo real de un rival ahora mismo; sin importe, lo borra. */
  async apuntarSaldo(ligaId: string, id: string, importe: string): Promise<Resultado<null>> {
    const liga = this.buscar(ligaId);
    if (!liga || !this.rivales(liga.id).some((r) => r.id === id)) {
      return { ok: false, status: 400, error: "Ese equipo no es un rival de esta liga." };
    }
    const saldo = leerImporte(importe);
    if (importe.trim() && saldo === null) {
      return { ok: false, status: 400, error: "Escribe el saldo entero en euros, por ejemplo 164.250.300." };
    }
    // Espera a la actualización en curso, que guardaría las partidas de antes.
    await this.actualizando.get(liga.id);
    const partidas = { ...this.de(liga.id).get<Record<string, Partida>>("partidas") };
    if (saldo === null) delete partidas[id];
    else partidas[id] = { saldo, en: Date.now() };
    this.de(liga.id).put("partidas", partidas);
    return { ok: true, datos: null };
  }

  /** Para lo que es un extra: si falla, no debe tumbar plantillas y cláusulas. */
  private async opcional<T>(que: string, leerlo: () => Promise<T>): Promise<T | null> {
    try {
      return await leerlo();
    } catch (e) {
      // Un bloqueo o una sesión caducada sí tienen que parar todo.
      if (e instanceof ErrorLaLiga && [403, 409, 429].includes(e.status)) throw e;
      console.warn(`No se pudo leer ${que}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  private async leerMiEquipo(clasificacion: unknown): Promise<MiEquipo | null> {
    const id = await this.opcional("el usuario", async () =>
      equipoPropio(clasificacion, await this.leerConSesion(RUTAS.yo))
    );
    if (!id) return null;
    const dinero = await this.opcional("el saldo", async () =>
      normalizarDinero(await this.leerConSesion(RUTAS.dinero(id)))
    );
    return { id, saldo: null, disponible: null, ...dinero };
  }

  private leerOfertas(ligaId: string, mercado: unknown, equipoId: string): Promise<Oferta[] | null> {
    return this.opcional("las ofertas", async () => {
      const ofertas: Oferta[] = [];
      for (const { jugadorId, ficha } of fichasConOferta(mercado, equipoId)) {
        await scheduler.wait(PAUSA_ENTRE_PLANTILLAS);
        ofertas.push(...normalizarOfertas(await this.leerConSesion(RUTAS.ofertas(ligaId, ficha)), jugadorId));
      }
      return ofertas;
    });
  }

  /** Trae lo nuevo del tablón y, si falta historial, sigue por donde iba. */
  private async leerTablon(ligaId: string): Promise<Tablon> {
    const previo = this.de(ligaId).get<Tablon>("tablon") ?? { movimientos: [], completo: false, siguiente: 0 };
    const porId = new Map(previo.movimientos.map((m) => [m.id, m]));
    const hasta = (completo: boolean, siguiente: number): Tablon => ({
      movimientos: [...porId.values()],
      completo,
      siguiente,
    });
    let enlazado = false;
    let pagina = 0;
    for (let i = 0; i < PAGINAS_POR_VEZ; i++) {
      await scheduler.wait(PAUSA_ENTRE_PLANTILLAS);
      const filas = await this.opcional(`la página ${pagina} del tablón`, () =>
        this.leerPaginaTablon(ligaId, pagina)
      );
      if (!filas) {
        // Sin nada nuevo leído, sigue valiendo lo que había.
        if (pagina === 0) return previo;
        break;
      }
      if (filas.length === 0) return hasta(porId.size > 0, pagina);
      const conocida = filas.some((m) => porId.has(m.id));
      for (const m of filas) if (!porId.has(m.id)) porId.set(m.id, m);
      pagina++;
      if (conocida && !enlazado) {
        if (previo.completo) return hasta(true, pagina);
        // Lo nuevo empuja lo viejo hacia delante, así que volver a `siguiente` no salta nada.
        enlazado = true;
        pagina = Math.max(pagina, previo.siguiente);
      }
    }
    // Se quedó a medias: la próxima vez sigue desde aquí, sin dejar huecos.
    return hasta(false, pagina);
  }

  private saldos(base: Parameters<typeof estimarSaldos>[0], partidas: Record<string, Partida>): { saldos: Saldos; paraGrupo: Saldos } {
    const { saldos: libre, evidencias, niveles, abiertas } = analizar(base);
    const seguido = estimarSaldos({ ...base, partidas });
    // Desde un saldo conocido se ve cada gasto: lo que sobra es lo cobrado por los anuncios.
    const c = seguido.control;
    const cobroVisto =
      c?.partida && base.ahora - c.partida.en >= DIAS_PARA_MEDIR * 24 * HORA && c.desglose.diarias > 0
        ? Math.min(1, Math.max(0, 1 - (c.max - c.real) / c.desglose.diarias))
        : null;
    const { equipos, aCiegas } = libre.completo
      ? estimarProbables({ evidencias, niveles, abiertas, propio: base.propio, cobroVisto })
      : { equipos: {}, aCiegas: null };
    const { control: propio, ...comun } = libre;
    // Para el enlace de la liga, un cálculo aparte sin ningún saldo real: con el propio se afinan
    // los de los demás, y de ahí se podría sacar una pista.
    const sinSaber = libre.completo ? estimarProbables({ evidencias, niveles, abiertas, propio: null }).equipos : {};
    const todos = propio && base.propio ? [...libre.equipos, { ...sinReal(propio), equipoId: base.propio.equipoId }] : libre.equipos;
    const paraGrupo: Saldos = { ...comun, equipos: todos.map((e) => ({ ...e, probable: sinSaber[e.equipoId] })), control: null };
    const saldos: Saldos = {
      ...seguido,
      equipos: seguido.equipos.map((e) => (e.partida || !equipos[e.equipoId] ? e : { ...e, probable: equipos[e.equipoId] })),
      cobroVisto,
      sinPartida: libre.control && { min: libre.control.min, max: libre.control.max, probable: aCiegas },
    };
    return { saldos, paraGrupo };
  }

  /** Se apunta cada cambio: LaLiga ya la ha subido otras veces y no guarda lo anterior. */
  private async leerRecompensas(): Promise<Recompensa[]> {
    // Solo se guardan los cambios vistos, para poder corregir lo anterior en el código.
    const { en = 0, cambios = [] } = this.kv.get<{ en: number; cambios: Recompensa[] }>("cambiosRecompensa") ?? {};
    const lista = [...RECOMPENSAS, ...cambios];
    const ahora = Date.now();
    if (ahora - en < RELEER_VALORES) return lista;
    const hoy = await this.opcional("la recompensa diaria", async () =>
      normalizarRecompensa(await leer(this.bases, RUTAS.recompensa, null))
    );
    if (!hoy) return lista;
    const ultima = lista.at(-1)!;
    const igual = ultima.veces === hoy.veces && ultima.normal === hoy.normal && ultima.premium === hoy.premium;
    const nuevos = igual ? cambios : [...cambios, { en: ahora, ...hoy }];
    this.kv.put("cambiosRecompensa", { en: ahora, cambios: nuevos });
    return [...RECOMPENSAS, ...nuevos];
  }

  /**
   * Guarda el once que se sugeriría ahora a cada equipo, para compararlo luego con lo que pase.
   * Es un extra: si falla, lo demás se actualiza igual.
   */
  private async estimar(ligaId: string, datos: DatosLiga): Promise<void> {
    const ahora = Date.now();
    const proxima = this.proximaJornada();
    if (!proxima || proxima.empieza - ahora > ESTIMAR_ANTES) return;
    try {
      const [partidos, onces] = await this.leerParaOnce();
      const oficial = this.kv.get<{ jornada: number; clubes: Confirmados }>("oncesConfirmados");
      const e = estimarJornada(datos, partidos, oficial?.jornada === proxima.jornada ? conConfirmados(onces, proxima.jornada, oficial.clubes) : onces, ahora);
      const kv = this.de(ligaId);
      if (e) kv.put("estimaciones", { ...kv.get<Record<number, Estimacion>>("estimaciones"), [e.jornada]: e });
    } catch (e) {
      console.warn("No se pudo estimar la jornada:", e instanceof Error ? e.message : e);
    }
  }

  private async leerPremium(ligaId: string): Promise<{ si: boolean; funciones: DatosLiga["funciones"] }> {
    const kv = this.de(ligaId);
    const previo = kv.get<{ en: number; si: boolean; funciones?: DatosLiga["funciones"] }>("premium");
    // Lo guardado antes de mirar las funciones se vuelve a leer.
    if (previo?.funciones !== undefined && Date.now() - previo.en < RELEER_JORNADA) return { si: previo.si, funciones: previo.funciones };
    const leido = await this.opcional("si la liga es premium", async () => {
      const ligas = await this.leerConSesion(RUTAS.ligas);
      return { si: esPremium(ligas, ligaId), funciones: funcionesPremium(ligas, ligaId) };
    });
    if (leido?.si == null) return { si: previo?.si ?? false, funciones: previo?.funciones ?? null };
    const premium = { si: leido.si, funciones: leido.funciones };
    kv.put("premium", { en: Date.now(), ...premium });
    return premium;
  }

  /** Cuándo empezó cada jornada y quién puntuó. Un extra: sin ello, el rango es más ancho. */
  private async jornadasEmpezadas(guardadas: JornadasGuardadas, ahora: number): Promise<Jornada[]> {
    let inicios = this.kv.get<{ en: number; fechas: Record<string, string> }>("inicios");
    if (!inicios || ahora - inicios.en > RELEER_JORNADA) {
      try {
        const res = await fetch(new URL("partidos.json", this.env.VALORES_URL), { signal: AbortSignal.timeout(15_000) });
        const fechas = res.ok ? ((await res.json()) as { inicios?: Record<string, string> }).inicios : undefined;
        if (!fechas) throw new Error(`HTTP ${res.status}, sin fechas`);
        inicios = { en: ahora, fechas };
        this.kv.put("inicios", inicios);
      } catch (e) {
        console.warn("No se pudo leer cuándo empezó cada jornada:", e instanceof Error ? e.message : e);
      }
    }
    return Object.entries(guardadas).flatMap(([n, { filas }]) => {
      const inicio = Date.parse(inicios?.fechas[n] ?? "");
      if (!(inicio < ahora)) return [];
      return [{ inicio, puntuaron: filas.filter((f) => f.puntos > 0).map((f) => f.equipoId) }];
    });
  }

  /** Es un extra: sin los valores se estima igual, con un rango más ancho. */
  private async conValores(ligaId: string, tablon: Tablon, jugadores: JugadorLiga[], usuarios: Record<string, string>): Promise<Tablon> {
    // Con el historial a medias se espera, para no bajar el fichero varias veces.
    const recientes = Date.now() - (this.de(ligaId).get<number>("aperturasEn") ?? 0) < RELEER_VALORES;
    if (!tablon.completo || recientes) return tablon;
    try {
      const res = await fetch(this.env.VALORES_URL, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const valores = (await res.json()) as ValoresDiarios;
      const movimientos = ponerPlantillas(ponerValores(tablon.movimientos, valores), jugadores, usuarios, valores);
      this.de(ligaId).put("iniciales", plantillasIniciales(movimientos, jugadores, usuarios, valores));
      // La web tarda en publicarse más que el Worker: hasta que el fichero traiga los exactos, se reintenta.
      if (valores.exacto) this.de(ligaId).put("aperturasEn", Date.now());
      return { ...tablon, movimientos };
    } catch (e) {
      console.warn("No se pudieron leer los valores diarios:", e instanceof Error ? e.message : e);
      return tablon;
    }
  }

  private async leerPaginaTablon(ligaId: string, pagina: number): Promise<Movimiento[]> {
    try {
      return normalizarActividad(await this.leerConSesion(RUTAS.actividad(ligaId, pagina)));
    } catch (e) {
      // Pasada la última página, un 404 es el final; en la primera es un fallo.
      if (pagina > 0 && e instanceof ErrorLaLiga && e.status === 404) return [];
      throw e;
    }
  }

  /** Lee la última jornada cerrada siempre, y las demás una vez al día. */
  private async leerJornadas(ligaId: string, semana: Semana): Promise<JornadasGuardadas> {
    const jornadas = { ...this.de(ligaId).get<JornadasGuardadas>("jornadas") };
    const cerradas = jornadasCerradas(semana, Date.now());
    for (let n = 1; n <= cerradas; n++) {
      const previa = jornadas[n];
      if (n < cerradas && previa && Date.now() - previa.leidaEn < RELEER_JORNADA) continue;
      await scheduler.wait(PAUSA_ENTRE_PLANTILLAS);
      const filas = await this.opcional(`la jornada ${n}`, async () =>
        normalizarJornada(await this.leerConSesion(RUTAS.jornada(ligaId, n)))
      );
      if (filas) jornadas[n] = { leidaEn: Date.now(), filas };
    }
    return jornadas;
  }

  /** Solo de la principal: las reglas y los pagos son los de ese grupo. */
  premios(): (Premios & { actualizadoEn: string }) | null {
    const liga = this.buscar("");
    if (!liga) return null;
    const datos = this.de(liga.id).get<DatosLiga>("datos");
    const guardadas = this.de(liga.id).get<JornadasGuardadas>("jornadas");
    if (!datos?.semana || !guardadas) return null;
    const jornadas = Object.fromEntries(Object.entries(guardadas).map(([n, j]) => [n, j.filas]));
    const cerradas = jornadasCerradas(datos.semana, Date.parse(datos.actualizadoEn));
    return { actualizadoEn: datos.actualizadoEn, ...calcularPremios(datos.equipos, jornadas, cerradas) };
  }

  mercado(id: string): MercadoPublico | null {
    const datos = this.datos(id)?.datos;
    return datos?.mercado ? { actualizadoEn: datos.actualizadoEn, jugadores: datos.mercado } : null;
  }

  private async maestro(): Promise<Record<string, FichaMaestra>> {
    const guardado = this.kv.get<{ en: number; fichas: Record<string, FichaMaestra> }>("maestro");
    if (guardado && Date.now() - guardado.en < MAESTRO_TTL) return guardado.fichas;
    const fichas = normalizarMaestro(
      await leer(this.bases, RUTAS.jugadores, null),
      await leer(this.bases, RUTAS.clubes, null)
    );
    this.kv.put("maestro", { en: Date.now(), fichas });
    return fichas;
  }

  private async leerConSesion(ruta: string): Promise<unknown> {
    const sesion = await this.sesionViva(false);
    try {
      return await leer(this.bases, ruta, sesion.bearer);
    } catch (e) {
      if (!(e instanceof ErrorLaLiga) || e.status !== 401) throw e;
      return leer(this.bases, ruta, (await this.sesionViva(true)).bearer);
    }
  }

  private async sesionViva(forzar: boolean): Promise<Sesion> {
    const sesion = this.kv.get<Sesion>("sesion");
    if (!sesion) throw new ErrorLaLiga(409, "Falta conectar la cuenta de LaLiga Fantasy.");
    if (!forzar && sesion.caducaEn - Date.now() > 5 * MINUTO) return sesion;
    this.renovando ??= this.renovarSesion(sesion).finally(() => {
      this.renovando = null;
    });
    return this.renovando;
  }

  private async renovarSesion(sesion: Sesion): Promise<Sesion> {
    try {
      const nueva = await renovar(this.bases, sesion, Date.now());
      // Si se ha desconectado a mitad, no hay que resucitar la sesión.
      if (this.kv.get("sesion") !== undefined) this.kv.put("sesion", nueva);
      return nueva;
    } catch (e) {
      if (e instanceof ErrorLaLiga && (e.status === 400 || e.status === 401)) {
        this.kv.delete("sesion");
        this.kv.put("loginCaducado", true);
        throw new ErrorLaLiga(409, "La sesión de LaLiga ha caducado: hay que volver a entrar.");
      }
      throw e;
    }
  }

  /** Con ligaId, el error queda apuntado en esa liga. */
  private async intentar<T>(tarea: () => Promise<T>, ligaId?: string): Promise<Resultado<T>> {
    const pausa = this.kv.get<number>("pausaHasta") ?? 0;
    if (pausa > Date.now()) {
      return { ok: false, status: 503, error: "En pausa: LaLiga rechazó las peticiones hace poco." };
    }
    try {
      return { ok: true, datos: await tarea() };
    } catch (e) {
      const status = e instanceof ErrorLaLiga ? e.status : 502;
      const error = e instanceof ErrorLaLiga ? e.message : "No se pudo hablar con LaLiga Fantasy.";
      if (!(e instanceof ErrorLaLiga)) console.error("Fallo inesperado", e);
      // Insistir tras un 403/429 es lo que convierte un bloqueo corto en largo.
      if (status === 403 || status === 429) this.kv.put("pausaHasta", Date.now() + PAUSA_BLOQUEO);
      if (!ligaId) this.kv.put("ultimoError", error);
      else if (this.buscar(ligaId)) this.de(ligaId).put("ultimoError", error);
      return { ok: false, status, error };
    }
  }
}

/** «164.250.300 €», «-72009295»… null si no es un número entero de euros. */
function leerImporte(texto: string): number | null {
  const limpio = texto.replace(/[\s€]/g, "").replace("−", "-");
  return /^-?(\d{1,10}|\d{1,3}(\.\d{3}){1,3})$/.test(limpio) ? Number(limpio.replaceAll(".", "")) : null;
}

// ---------- HTTP ----------

const portador = (request: Request) => request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";

async function claveCorrecta(request: Request, clave: string | undefined): Promise<boolean> {
  // Sin clave configurada, o demasiado corta para aguantar pruebas, no entra nadie.
  if (!clave || clave.length < LARGO_MINIMO_CLAVE) return false;
  const recibida = portador(request);
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(recibida)),
    crypto.subtle.digest("SHA-256", enc.encode(clave)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function json(cuerpo: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

function respuesta<T>(r: Resultado<T>): Response {
  if (r.ok) return json({ datos: r.datos });
  // Un 401/403 de LaLiga no significa que falle la clave de esta web.
  return json({ error: r.error }, r.status === 401 || r.status === 403 ? 502 : r.status);
}

function cors(request: Request, env: Env): Record<string, string> {
  const origen = request.headers.get("Origin");
  const base = { Vary: "Origin" };
  if (!origen || !env.ORIGENES.split(",").includes(origen)) return base;
  return {
    ...base,
    "Access-Control-Allow-Origin": origen,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

/** Los campos de texto del cuerpo; vacío si no vienen. */
async function leerCampos(request: Request): Promise<(nombre: string) => string> {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  return (nombre) => {
    const v = cuerpo?.[nombre];
    return typeof v === "string" ? v : "";
  };
}

const registroDe = (env: Env) => env.REGISTRO.getByName("registro");
const PRINCIPAL = "principal";
const ligaDeAmigo = (env: Env, id: string) => env.LIGA.getByName(`amigo:${id}`);

/** El amigo al que pertenece la clave recibida, o null. */
async function amigoDe(request: Request, env: Env): Promise<{ id: string; nombre: string } | null> {
  // Lo que no tiene forma de clave no llega a despertar al registro.
  const p = partir(portador(request), "amigo");
  const ficha = p && (await registroDe(env).validar(p.id, p.secreto));
  return ficha ? { id: p.id, nombre: ficha.nombre } : null;
}

const sinReal = (propio: NonNullable<Saldos["control"]>) => {
  const { real, ...resto } = propio;
  void real;
  return resto;
};

type Acceso = {
  liga: DurableObjectStub<Liga>;
  /** Con el enlace de una liga, la única que se ve, y sin lo privado de la cuenta. */
  soloLiga: string | null;
};

/** A qué da derecho la clave recibida: la de lectura, la de un amigo o la del enlace de una liga. */
async function accesoDe(request: Request, env: Env): Promise<Acceso | null> {
  if (await claveCorrecta(request, env.READ_KEY)) return { liga: env.LIGA.getByName(PRINCIPAL), soloLiga: null };
  const p = partir(portador(request), "grupo");
  if (p) {
    const grupo = await registroDe(env).validarGrupo(p.id, p.secreto);
    return grupo && { liga: env.LIGA.getByName(grupo.cuenta), soloLiga: grupo.ligaId };
  }
  const amigo = await amigoDe(request, env);
  return amigo && { liga: ligaDeAmigo(env, amigo.id), soloLiga: null };
}

/** El enlace para repartir. Detrás de #, para que no llegue a ningún servidor ni a sus registros. */
const enlaceDe = (env: Env, clave: string) => `${new URL("cuenta", env.VALORES_URL)}#liga=${clave}`;

async function enlacesDe(env: Env, cuenta: string): Promise<Record<string, string>> {
  const claves = await registroDe(env).compartidas(cuenta);
  return Object.fromEntries(Object.entries(claves).map(([id, clave]) => [id, enlaceDe(env, clave)]));
}

async function compartirLiga(env: Env, cuenta: string, ligaId: string, nuevo: boolean): Promise<Response> {
  const ligas = await env.LIGA.getByName(cuenta).seguidas();
  if (!ligas.some((l) => l.id === ligaId)) return json({ error: "Esa liga no se está siguiendo." }, 400);
  return json({ datos: { url: enlaceDe(env, await registroDe(env).compartir(cuenta, ligaId, nuevo)) } });
}

/** Al dejar de seguir una liga, su enlace tampoco vale. */
async function quitarLiga(env: Env, cuenta: string, ligaId: string): Promise<Response> {
  const r = await env.LIGA.getByName(cuenta).quitarLiga(ligaId);
  if (r.ok) await registroDe(env).dejarDeCompartir(cuenta, ligaId);
  return respuesta(r);
}

/** Lo que cada amigo puede hacer con su propia cuenta, y solo con ella. */
async function gestionarCuenta(accion: string, amigo: { id: string; nombre: string }, env: Env, campo: (n: string) => string) {
  const liga = ligaDeAmigo(env, amigo.id);
  const cuenta = `amigo:${amigo.id}`;
  switch (accion) {
    case "estado":
      return json({ datos: { nombre: amigo.nombre, ...(await liga.estado()), enlaces: await enlacesDe(env, cuenta) } });
    case "compartir":
      return compartirLiga(env, cuenta, campo("liga"), campo("nuevo") === "si");
    case "compartir/quitar":
      await registroDe(env).dejarDeCompartir(cuenta, campo("liga") || "-");
      return json({ datos: null });
    case "login/iniciar":
      return respuesta(await liga.iniciarLogin());
    case "login/terminar":
      return respuesta(await liga.terminarLogin(campo("direccion")));
    case "ligas":
      return respuesta(await liga.ligas());
    case "liga":
      return respuesta(await liga.anadirLiga(campo("id")));
    case "liga/quitar":
      return quitarLiga(env, cuenta, campo("id"));
    case "actualizar":
      return respuesta(await liga.actualizarSiToca(campo("liga")));
    case "avisos/iniciar":
      return respuesta(await liga.iniciarAvisos());
    case "avisos/terminar":
      return respuesta(await liga.terminarAvisos());
    case "avisos/quitar":
      return respuesta(await liga.activarAvisos(""));
    case "desconectar":
      await registroDe(env).dejarDeCompartir(cuenta);
      await liga.desconectar();
      return json({ datos: null });
    case "borrar":
      await registroDe(env).quitar(amigo.id);
      await liga.desconectar();
      return json({ datos: null });
  }
  return json({ error: "No existe" }, 404);
}

/** A quien invita solo se le dice si la cuenta funciona: ni ligas, ni equipos, ni saldo. */
async function listaDeAmigos(env: Env): Promise<(Amigo & { conectado: boolean; ultimaActualizacion: string | null })[]> {
  return Promise.all(
    (await registroDe(env).lista()).map(async (a) => {
      if (!a.aceptada) return { ...a, conectado: false, ultimaActualizacion: null };
      const { conectado, ligas } = await ligaDeAmigo(env, a.id).estado();
      const fechas = ligas.flatMap((l) => l.ultimaActualizacion ?? []).sort();
      return { ...a, conectado, ultimaActualizacion: fechas.at(-1) ?? null };
    })
  );
}

/** Actualiza una cuenta; de una liga en una. false si LaLiga pide parar. */
async function repasar(liga: DurableObjectStub<Liga>, quien: string): Promise<boolean> {
  const estado = await liga.estado();
  if (estado.loginCaducado) await liga.avisarSiCaduco();
  if (!estado.conectado) return true;
  for (const { id } of estado.ligas) {
    const r = await liga.actualizar(id);
    if (r.ok) continue;
    console.warn(`Actualización fallida de ${quien}:`, r.error);
    await liga.avisarSiCaduco();
    if (r.status === 429) return false;
  }
  return true;
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    const principal = env.LIGA.getByName(PRINCIPAL);

    if (pathname === "/alta" || pathname.startsWith("/cuenta/")) {
      const cabeceras = cors(request, env);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      if (request.method !== "POST") return json({ error: "Método no permitido" }, 405, cabeceras);
      const conCors = (r: Response) => {
        for (const [k, v] of Object.entries(cabeceras)) r.headers.set(k, v);
        return r;
      };
      if (pathname === "/alta") {
        const invitacion = (await leerCampos(request))("invitacion");
        const alta = partir(invitacion, "invitacion") && (await registroDe(env).aceptar(invitacion));
        if (!alta) return json({ error: "Esta invitación no vale: ya se ha usado o ha caducado. Pide otra." }, 400, cabeceras);
        await ligaDeAmigo(env, alta.id).invitar();
        return json({ datos: { clave: alta.clave, nombre: alta.nombre } }, 200, cabeceras);
      }
      const amigo = await amigoDe(request, env);
      if (!amigo) return json({ error: "Clave incorrecta" }, 401, cabeceras);
      return conCors(await gestionarCuenta(pathname.slice("/cuenta/".length), amigo, env, await leerCampos(request)));
    }

    // Con la misma clave con la que se ven: solo pide a LaLiga los datos que ya se descargan solos.
    if (pathname === "/actualizar") {
      const cabeceras = cors(request, env);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      if (request.method !== "POST") return json({ error: "Método no permitido" }, 405, cabeceras);
      const acceso = await accesoDe(request, env);
      if (!acceso) return json({ error: "Clave incorrecta" }, 401, cabeceras);
      const { liga, soloLiga } = acceso;
      const id = soloLiga ?? (await leerCampos(request))("liga");
      const r = await liga.actualizarSiToca(id, soloLiga ? DESCANSO_GRUPO : DESCANSO_WEB);
      if (!r.ok) return json({ error: r.error }, r.status === 401 || r.status === 403 ? 502 : r.status, cabeceras);
      return json({ actualizadoEn: (await liga.datos(id))?.datos.actualizadoEn ?? null }, 200, cabeceras);
    }

    if (["/ligas", "/liga", "/operaciones", "/alineaciones", "/analisis", "/mercado"].includes(pathname)) {
      const cabeceras = cors(request, env);
      const pedida = searchParams.get("liga") ?? "";
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      if (request.method !== "GET") return json({ error: "Método no permitido" }, 405, cabeceras);
      // Sin clave, solo el mercado de la liga principal: lo ve todo el grupo y no lleva
      // nombres de mánagers ni pujas.
      const publico = pathname === "/mercado" && !pedida && !portador(request);
      const acceso = publico ? { liga: principal, soloLiga: null } : await accesoDe(request, env);
      if (!acceso) return json({ error: "Clave incorrecta" }, 401, cabeceras);
      const { liga, soloLiga } = acceso;
      const id = pedida || (soloLiga ?? "");
      const ligas = (await liga.seguidas()).filter((l) => !soloLiga || l.id === soloLiga);
      if (pathname === "/ligas") {
        // Los premios en euros son los del grupo de la principal.
        const [conPremios] = await principal.seguidas();
        return json(ligas.map((l) => ({ ...l, premios: l.id === conPremios?.id })), 200, cabeceras);
      }
      if (id && !ligas.some((l) => l.id === id)) return json({ error: "Esa liga ya no se sigue." }, 404, cabeceras);
      if (pathname === "/mercado") {
        const mercado = await liga.mercado(id);
        if (!mercado) return json({ error: "Todavía no hay datos del mercado." }, 503, cabeceras);
        return json(mercado, 200, publico ? { ...cabeceras, "Cache-Control": "public, max-age=60" } : cabeceras);
      }
      if (pathname === "/operaciones") {
        const operaciones = await liga.operaciones(id);
        if (!operaciones) return json({ error: "Falta actualizar los datos de la liga." }, 503, cabeceras);
        return json(operaciones, 200, cabeceras);
      }
      if (pathname === "/alineaciones") {
        const estimaciones = await liga.estimaciones(id);
        if (!estimaciones) return json({ error: "Todavía no hay datos de la liga." }, 503, cabeceras);
        return json(estimaciones, 200, cabeceras);
      }
      if (pathname === "/analisis") {
        // Lleva el saldo real de la cuenta.
        if (soloLiga) return json({ error: "Hace falta una cuenta conectada." }, 403, cabeceras);
        const analisis = await liga.analisis(id);
        if (!analisis) return json({ error: "Todavía no hay datos de la liga." }, 503, cabeceras);
        return json(analisis, 200, cabeceras);
      }
      const r = await (soloLiga ? liga.datosGrupo(soloLiga) : liga.datos(id));
      if (!r) return json({ error: "Todavía no hay datos de la liga." }, 503, cabeceras);
      return json({ ...r.datos, aviso: r.aviso }, 200, cabeceras);
    }

    // Sin clave: son los premios de un grupo de amigos, sin nada de la cuenta.
    if (pathname === "/premios" && request.method === "GET") {
      const cabeceras = cors(request, env);
      const premios = await principal.premios();
      if (!premios) return json({ error: "Todavía no hay resultados de las jornadas." }, 503, cabeceras);
      return json(premios, 200, { ...cabeceras, "Cache-Control": "public, max-age=60" });
    }

    if (pathname === "/admin" && request.method === "GET") return PAGINA_ADMIN();

    if (pathname.startsWith("/admin/") && request.method === "POST") {
      if (!(await claveCorrecta(request, env.ADMIN_KEY))) return json({ error: "Clave incorrecta" }, 401);
      const campo = await leerCampos(request);
      const liga = principal;
      switch (pathname) {
        case "/admin/amigos":
          return json({ datos: await listaDeAmigos(env) });
        case "/admin/amigos/invitar": {
          const nombre = campo("nombre").trim().slice(0, 40);
          if (!nombre) return json({ error: "Falta el nombre." }, 400);
          const invitacion = await registroDe(env).invitar(nombre);
          if (!invitacion) return json({ error: "La beta está llena: quita a alguien antes." }, 400);
          // Detrás de #, para que no llegue a ningún servidor ni a sus registros.
          return json({ datos: { url: `${new URL("cuenta", env.VALORES_URL)}#invitacion=${invitacion}` } });
        }
        case "/admin/amigos/quitar": {
          const id = campo("id");
          if (!(await registroDe(env).lista()).some((a) => a.id === id)) return json({ error: "Ese amigo ya no está." }, 400);
          await registroDe(env).quitar(id);
          await ligaDeAmigo(env, id).desconectar();
          return json({ datos: null });
        }
        case "/admin/estado":
          return json({ datos: await liga.estado() });
        case "/admin/login/iniciar":
          return respuesta(await liga.iniciarLogin());
        case "/admin/login/terminar":
          return respuesta(await liga.terminarLogin(campo("direccion")));
        case "/admin/ligas":
          return respuesta(await liga.ligas());
        case "/admin/liga":
          return respuesta(await liga.anadirLiga(campo("id")));
        case "/admin/liga/quitar":
          return quitarLiga(env, PRINCIPAL, campo("id"));
        case "/admin/enlaces":
          return json({ datos: await enlacesDe(env, PRINCIPAL) });
        case "/admin/compartir":
          return compartirLiga(env, PRINCIPAL, campo("liga"), campo("nuevo") === "si");
        case "/admin/compartir/quitar":
          await registroDe(env).dejarDeCompartir(PRINCIPAL, campo("liga") || "-");
          return json({ datos: null });
        case "/admin/actualizar":
          return respuesta(await liga.actualizar(campo("liga")));
        case "/admin/rivales":
          return json({ datos: await liga.rivales(campo("liga")) });
        case "/admin/saldo":
          return respuesta(await liga.apuntarSaldo(campo("liga"), campo("id"), campo("saldo")));
        case "/admin/avisos":
          return respuesta(await liga.activarAvisos(campo("token").trim()));
        case "/admin/probar-onces":
          return respuesta(await liga.probarOnces());
        case "/admin/desconectar":
          await registroDe(env).dejarDeCompartir(PRINCIPAL);
          await liga.desconectar();
          return json({ datos: null });
      }
    }
    return json({ error: "No existe" }, 404);
  },

  async scheduled(_evento, env): Promise<void> {
    if (!(await repasar(env.LIGA.getByName(PRINCIPAL), "la cuenta principal"))) return;
    const amigos = (await registroDe(env).lista()).filter((a) => a.aceptada);
    // Pocas a la vez, para no juntar peticiones a LaLiga; si una falla, las demás siguen.
    for (let i = 0; i < amigos.length; i += CUENTAS_A_LA_VEZ) {
      const grupo = await Promise.allSettled(
        amigos.slice(i, i + CUENTAS_A_LA_VEZ).map((a) => repasar(ligaDeAmigo(env, a.id), `la cuenta ${a.id}`))
      );
      if (grupo.some((r) => r.status === "fulfilled" && !r.value)) return;
    }
  },
} satisfies ExportedHandler<Env>;
