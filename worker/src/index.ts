import { DurableObject } from "cloudflare:workers";
import type { Proyecciones } from "../../lib/robos.ts";
import { PAGINA_ADMIN } from "./admin.ts";
import { ANTELACION, aperturas, buscarChat, enviar, mensajeRobos, robosListos, type Telegram } from "./alertas.ts";
import { calcularPremios, type Premios } from "./premios.ts";
import { detectarSubidas, estimarSaldos, medirTendencia, operacionesDe, ponerClausulas, ponerValores, saldoConFrecuencia, type Jornada, type Movimiento, type Operaciones, type Partida, type Saldos, type Subida, type ValoresDiarios } from "./saldos.ts";
import {
  ErrorLaLiga,
  RUTAS,
  canjearCodigo,
  crearLogin,
  equipoPropio,
  extraerCodigo,
  jornadasCerradas,
  leer,
  normalizarActividad,
  normalizarClasificacion,
  normalizarDinero,
  normalizarJornada,
  normalizarLigas,
  normalizarMaestro,
  normalizarMercado,
  normalizarPlantilla,
  normalizarSemana,
  renovar,
  usuariosDe,
  type Bases,
  type DatosLiga,
  type MiEquipo,
  type FichaMaestra,
  type JugadorLiga,
  type LoginPendiente,
  type MercadoPublico,
  type PuntosJornada,
  type Semana,
  type Sesion,
} from "./laliga.ts";

export interface Env {
  LIGA: DurableObjectNamespace<Liga>;
  ADMIN_KEY?: string;
  READ_KEY?: string;
  ORIGENES: string;
  /** valores.json publicado con la web; partidos.json está al lado. */
  VALORES_URL: string;
  /** Solo para las pruebas: apuntan a un servidor falso. */
  API_BASE?: string;
  LOGIN_BASE?: string;
  TELEGRAM_BASE?: string;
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

/** Una jornada cerrada aún puede cambiar (partidos aplazados, correcciones). */
const RELEER_JORNADA = 24 * HORA;

type JornadasGuardadas = Record<number, { leidaEn: number; filas: PuntosJornada[] }>;
type Tablon = {
  movimientos: Movimiento[];
  /** true si se llegó al principio y no quedan huecos. */
  completo: boolean;
  /** Primera página sin leer, mientras no está completo. */
  siguiente: number;
};
type LigaElegida = { id: string; nombre: string };
type Resultado<T> = { ok: true; datos: T } | { ok: false; status: number; error: string };

export type Estado = {
  conectado: boolean;
  loginCaducado: boolean;
  liga: LigaElegida | null;
  ultimaActualizacion: string | null;
  ultimoError: string | null;
  enPausaHasta: string | null;
  /** Nombre del chat de Telegram que recibe los avisos. */
  avisos: string | null;
  ultimoFalloAviso: string | null;
};

/**
 * Único dueño de la sesión y de los datos. Al ser un solo objeto, dos
 * renovaciones no pueden pisarse y gastar dos veces el mismo refresh token.
 */
export class Liga extends DurableObject<Env> {
  private renovando: Promise<Sesion> | null = null;
  private actualizando: Promise<Resultado<null>> | null = null;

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
    return {
      conectado: this.kv.get("sesion") !== undefined,
      loginCaducado: this.kv.get<boolean>("loginCaducado") ?? false,
      liga: this.kv.get<LigaElegida>("liga") ?? null,
      ultimaActualizacion: this.kv.get<DatosLiga>("datos")?.actualizadoEn ?? null,
      ultimoError: this.kv.get<string>("ultimoError") ?? null,
      enPausaHasta: pausa > Date.now() ? new Date(pausa).toISOString() : null,
      avisos: this.kv.get<Telegram>("telegram")?.nombre ?? null,
      ultimoFalloAviso: this.kv.get<string>("falloAviso") ?? null,
    };
  }

  datos(): { datos: DatosLiga | null; estado: Estado } {
    return { datos: this.kv.get<DatosLiga>("datos") ?? null, estado: this.estado() };
  }

  operaciones(): Operaciones | null {
    const tablon = this.kv.get<Tablon>("tablon");
    const usuarios = this.kv.get<Record<string, string>>("usuarios");
    if (!tablon || !usuarios) return null;
    const jornadas = Object.entries(this.kv.get<JornadasGuardadas>("jornadas") ?? {}).map(
      ([n, { filas }]) => [n, Object.fromEntries(filas.map((f) => [f.equipoId, f.puntos]))]
    );
    return {
      completo: tablon.completo,
      movimientos: operacionesDe(tablon.movimientos, usuarios),
      jornadas: Object.fromEntries(jornadas),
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

  async elegirLiga(id: string): Promise<Resultado<null>> {
    const ligas = await this.ligas();
    if (!ligas.ok) return ligas;
    const liga = ligas.datos.find((l) => l.id === id);
    if (!liga) return { ok: false, status: 400, error: "Esa liga no es de esta cuenta." };
    if (this.kv.get<LigaElegida>("liga")?.id !== id) {
      this.kv.delete("datos");
      this.kv.delete("jornadas");
      this.kv.delete("tablon");
      this.kv.delete("usuarios");
      this.kv.delete("subidas");
      this.kv.delete("partidas");
      this.kv.delete("valoresLibreEn");
      this.kv.delete("revisadoHasta");
    }
    this.kv.put("liga", liga);
    return { ok: true, datos: null };
  }

  /** Borra la sesión y los datos guardados. */
  async desconectar(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  actualizar(): Promise<Resultado<null>> {
    this.actualizando ??= this.intentar(() => this.descargar()).finally(() => {
      this.actualizando = null;
    });
    return this.actualizando;
  }

  private async descargar(): Promise<null> {
    const liga = this.kv.get<LigaElegida>("liga");
    if (!liga) throw new ErrorLaLiga(409, "Falta conectar la cuenta y elegir la liga.");

    const maestro = await this.maestro();
    const semana = normalizarSemana(await leer(this.bases, RUTAS.semana, null));
    const clasificacion = await this.leerConSesion(RUTAS.clasificacion(liga.id));
    const equipos = normalizarClasificacion(clasificacion);
    const jugadores: JugadorLiga[] = [];
    for (const equipo of equipos) {
      await scheduler.wait(PAUSA_ENTRE_PLANTILLAS);
      const plantilla = await this.leerConSesion(RUTAS.plantilla(liga.id, equipo.id));
      jugadores.push(...normalizarPlantilla(plantilla, equipo.id, maestro));
    }
    const mercado = await this.opcional("el mercado", async () =>
      normalizarMercado(await this.leerConSesion(RUTAS.mercado(liga.id)), maestro)
    );
    const miEquipo = await this.leerMiEquipo(clasificacion);
    const dineroEn = Date.now();
    const jornadas = semana ? await this.leerJornadas(liga.id, semana) : null;
    const tablon = await this.conValores(await this.leerTablon(liga.id));
    // Si han elegido otra liga (o desconectado) mientras tanto, esto ya no vale.
    if (this.kv.get<LigaElegida>("liga")?.id !== liga.id) return null;
    // Todo o nada: con una plantilla sin leer se conservan los datos anteriores.
    const ahora = Date.now();
    const previos = this.kv.get<DatosLiga>("datos");
    const subidas = [
      ...(this.kv.get<Subida[]>("subidas") ?? []),
      ...detectarSubidas(previos?.jugadores ?? [], jugadores, ahora),
    ];
    const usuarios = usuariosDe(clasificacion);
    if (previos) {
      tablon.movimientos = ponerClausulas(
        tablon.movimientos, previos.jugadores, Date.parse(previos.actualizadoEn), usuarios
      );
    }
    // El saldo propio de la primera vez queda fijo: estimar desde él y comparar con el
    // real de cada momento dice si el seguimiento funciona.
    const partidas = { ...this.kv.get<Record<string, Partida>>("partidas") };
    if (miEquipo?.saldo != null) partidas[miEquipo.id] ??= { saldo: miEquipo.saldo, en: dineroEn };
    const base = {
      ...tablon,
      usuarios,
      jugadores,
      subidas,
      propio: miEquipo?.saldo != null ? { equipoId: miEquipo.id, saldo: miEquipo.saldo } : null,
      jornadas: await this.jornadasEmpezadas(jornadas ?? {}, ahora),
      ahora,
    };
    const datos: DatosLiga = {
      liga: liga.nombre,
      actualizadoEn: new Date().toISOString(),
      semana,
      equipos,
      jugadores,
      mercado,
      miEquipo,
      saldos:
        Object.keys(usuarios).length < equipos.length
          ? null
          : this.saldos(base, partidas),
    };
    this.kv.put("datos", datos);
    this.kv.put("tablon", tablon);
    this.kv.put("usuarios", usuarios);
    this.kv.put("subidas", subidas);
    this.kv.put("partidas", partidas);
    if (jornadas) this.kv.put("jornadas", jornadas);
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
      await enviar(this.telegramBase, t, "✅ Avisos activados. Te escribiré unos 5 minutos antes de que se abra la cláusula de un jugador rentable que puedas pagar.");
      this.kv.put("telegram", t);
      this.kv.delete("falloAviso");
      await this.programarAviso();
      return { ok: true, datos: { nombre: t.nombre } };
    } catch (e) {
      return { ok: false, status: 400, error: e instanceof Error ? e.message : "No se pudo activar." };
    }
  }

  /** Despierta justo antes de la próxima cláusula rival que se abre, sin repetir las ya miradas. */
  private async programarAviso(): Promise<void> {
    const datos = this.kv.get<DatosLiga>("datos");
    const [proxima] = datos && this.kv.get("telegram")
      ? aperturas(datos, this.kv.get<number>("revisadoHasta") ?? 0, Date.now())
      : [];
    if (proxima) await this.ctx.storage.setAlarm(Math.max(Date.now(), proxima.abre - ANTELACION));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm(): Promise<void> {
    const desde = this.kv.get<number>("revisadoHasta") ?? 0;
    const hasta = Date.now() + ANTELACION;
    // Se marca antes de releer, porque al acabar de releer se programa el siguiente.
    this.kv.put("revisadoHasta", hasta);
    // Si falla, valen los datos del último repaso, de hace media hora como mucho.
    await this.actualizar();
    await this.programarAviso();
    const datos = this.kv.get<DatosLiga>("datos");
    if (!datos) return;
    const ahora = Date.now();
    const lista = aperturas(datos, desde, ahora).filter((a) => a.abre <= hasta);
    if (lista.length === 0) return;
    await this.avisar(async () => {
      const res = await fetch(new URL("proyecciones.json", this.env.VALORES_URL), { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`No se pudieron leer las proyecciones: HTTP ${res.status}.`);
      const robos = robosListos(lista, datos, (await res.json()) as Proyecciones);
      return robos.length ? mensajeRobos(robos, datos, Date.now()) : null;
    });
  }

  /** Manda el mensaje con algún reintento: si falla, queda apuntado para /admin. */
  private async avisar(texto: () => Promise<string | null>): Promise<boolean> {
    const t = this.kv.get<Telegram>("telegram");
    if (!t) return false;
    for (let i = 1; i <= 3; i++) {
      try {
        const mensaje = await texto();
        if (mensaje) await enviar(this.telegramBase, t, mensaje);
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
    const texto = "⚠️ La sesión de LaLiga ha caducado: no habrá más avisos hasta que vuelvas a entrar en la página /admin.";
    if (await this.avisar(async () => texto)) this.kv.put("avisadoCaducado", true);
  }

  /** Rivales, con el saldo real que se haya apuntado de cada uno. */
  rivales(): { id: string; nombre: string; partida: Partida | null }[] {
    const datos = this.kv.get<DatosLiga>("datos");
    const partidas = this.kv.get<Record<string, Partida>>("partidas") ?? {};
    return (datos?.equipos ?? [])
      .filter((e) => e.id !== datos?.miEquipo?.id)
      .map((e) => ({ id: e.id, nombre: e.nombre, partida: partidas[e.id] ?? null }));
  }

  /** Apunta el saldo real de un rival ahora mismo; sin importe, lo borra. */
  async apuntarSaldo(id: string, importe: string): Promise<Resultado<null>> {
    if (!this.rivales().some((r) => r.id === id)) {
      return { ok: false, status: 400, error: "Ese equipo no es un rival de esta liga." };
    }
    const saldo = leerImporte(importe);
    if (importe.trim() && saldo === null) {
      return { ok: false, status: 400, error: "Escribe el saldo entero en euros, por ejemplo 164.250.300." };
    }
    // Espera a la actualización en curso, que guardaría las partidas de antes.
    if (this.actualizando) await this.actualizando;
    const partidas = { ...this.kv.get<Record<string, Partida>>("partidas") };
    if (saldo === null) delete partidas[id];
    else partidas[id] = { saldo, en: Date.now() };
    this.kv.put("partidas", partidas);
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

  /** Trae lo nuevo del tablón y, si falta historial, sigue por donde iba. */
  private async leerTablon(ligaId: string): Promise<Tablon> {
    const previo = this.kv.get<Tablon>("tablon") ?? { movimientos: [], completo: false, siguiente: 0 };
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

  private saldos(base: Parameters<typeof estimarSaldos>[0], partidas: Record<string, Partida>): Saldos {
    const libre = estimarSaldos(base);
    const frecuencia = libre.control?.habitos?.frecuencia;
    return {
      ...estimarSaldos({ ...base, partidas }),
      tendencia: medirTendencia(libre),
      sinPartida: libre.control && {
        min: libre.control.min,
        max: libre.control.max,
        porHabitos: frecuencia == null ? null : saldoConFrecuencia(libre.control, frecuencia),
      },
    };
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
  private async conValores(tablon: Tablon): Promise<Tablon> {
    // Con el historial a medias se espera, para no bajar el fichero varias veces.
    const recientes = Date.now() - (this.kv.get<number>("valoresLibreEn") ?? 0) < RELEER_VALORES;
    if (!tablon.completo || recientes) return tablon;
    try {
      const res = await fetch(this.env.VALORES_URL, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const valores = (await res.json()) as ValoresDiarios;
      const movimientos = ponerValores(tablon.movimientos, valores);
      this.kv.put("valoresLibreEn", Date.now());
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
    const jornadas = { ...this.kv.get<JornadasGuardadas>("jornadas") };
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

  premios(): (Premios & { actualizadoEn: string }) | null {
    const datos = this.kv.get<DatosLiga>("datos");
    const guardadas = this.kv.get<JornadasGuardadas>("jornadas");
    if (!datos?.semana || !guardadas) return null;
    const jornadas = Object.fromEntries(Object.entries(guardadas).map(([n, j]) => [n, j.filas]));
    const cerradas = jornadasCerradas(datos.semana, Date.parse(datos.actualizadoEn));
    return { actualizadoEn: datos.actualizadoEn, ...calcularPremios(datos.equipos, jornadas, cerradas) };
  }

  mercado(): MercadoPublico | null {
    const datos = this.kv.get<DatosLiga>("datos");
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

  private async intentar<T>(tarea: () => Promise<T>): Promise<Resultado<T>> {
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
      this.kv.put("ultimoError", error);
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

async function claveCorrecta(request: Request, clave: string | undefined): Promise<boolean> {
  // Sin clave configurada, o demasiado corta para aguantar pruebas, no entra nadie.
  if (!clave || clave.length < LARGO_MINIMO_CLAVE) return false;
  const recibida = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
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
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Max-Age": "86400",
  };
}

async function campo(request: Request, nombre: string): Promise<string> {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const v = cuerpo?.[nombre];
  return typeof v === "string" ? v : "";
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const liga = env.LIGA.getByName("principal");

    if (pathname === "/liga" || pathname === "/operaciones") {
      const cabeceras = cors(request, env);
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
      if (request.method !== "GET") return json({ error: "Método no permitido" }, 405, cabeceras);
      if (!(await claveCorrecta(request, env.READ_KEY))) {
        return json({ error: "Clave incorrecta" }, 401, cabeceras);
      }
      if (pathname === "/operaciones") {
        const operaciones = await liga.operaciones();
        if (!operaciones) return json({ error: "Falta actualizar los datos de la liga." }, 503, cabeceras);
        return json(operaciones, 200, cabeceras);
      }
      const { datos, estado } = await liga.datos();
      if (!datos) return json({ error: "Todavía no hay datos de la liga." }, 503, cabeceras);
      return json({ ...datos, aviso: estado.ultimoError }, 200, cabeceras);
    }

    // Sin clave: lo ve todo el grupo y no lleva nombres de mánagers ni pujas.
    if (pathname === "/mercado" && request.method === "GET") {
      const cabeceras = cors(request, env);
      const mercado = await liga.mercado();
      if (!mercado) return json({ error: "Todavía no hay datos del mercado." }, 503, cabeceras);
      return json(mercado, 200, { ...cabeceras, "Cache-Control": "public, max-age=60" });
    }

    // Sin clave: es lo mismo que ya enseña el Google Sheet compartido del grupo.
    if (pathname === "/premios" && request.method === "GET") {
      const cabeceras = cors(request, env);
      const premios = await liga.premios();
      if (!premios) return json({ error: "Todavía no hay resultados de las jornadas." }, 503, cabeceras);
      return json(premios, 200, { ...cabeceras, "Cache-Control": "public, max-age=60" });
    }

    if (pathname === "/admin" && request.method === "GET") return PAGINA_ADMIN();

    if (pathname.startsWith("/admin/") && request.method === "POST") {
      if (!(await claveCorrecta(request, env.ADMIN_KEY))) return json({ error: "Clave incorrecta" }, 401);
      switch (pathname) {
        case "/admin/estado":
          return json({ datos: await liga.estado() });
        case "/admin/login/iniciar":
          return respuesta(await liga.iniciarLogin());
        case "/admin/login/terminar":
          return respuesta(await liga.terminarLogin(await campo(request, "direccion")));
        case "/admin/ligas":
          return respuesta(await liga.ligas());
        case "/admin/liga":
          return respuesta(await liga.elegirLiga(await campo(request, "id")));
        case "/admin/actualizar":
          return respuesta(await liga.actualizar());
        case "/admin/rivales":
          return json({ datos: await liga.rivales() });
        case "/admin/saldo": {
          const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          return respuesta(await liga.apuntarSaldo(String(cuerpo?.id ?? ""), String(cuerpo?.saldo ?? "")));
        }
        case "/admin/avisos":
          return respuesta(await liga.activarAvisos((await campo(request, "token")).trim()));
        case "/admin/desconectar":
          await liga.desconectar();
          return json({ datos: null });
      }
    }
    return json({ error: "No existe" }, 404);
  },

  async scheduled(_evento, env): Promise<void> {
    const liga = env.LIGA.getByName("principal");
    const estado = await liga.estado();
    if (estado.loginCaducado) await liga.avisarSiCaduco();
    if (!estado.conectado || !estado.liga) return;
    const r = await liga.actualizar();
    if (!r.ok) {
      console.warn("Actualización fallida:", r.error);
      await liga.avisarSiCaduco();
    }
  },
} satisfies ExportedHandler<Env>;
