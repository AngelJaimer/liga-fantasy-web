"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CONTROL } from "@/components/Campo";
import CuentaInvitado from "@/components/CuentaInvitado";
import PedirClave from "@/components/PedirClave";
import { Aviso, BOTON, BOTON_SUAVE, Cargando, TARJETA, Titulo } from "@/components/Ui";
import { aceptarInvitacion, cuentaDe, esInvitado, esPersonal, type Cuenta } from "@/lib/cuenta";
import { useLiga } from "@/lib/LigaProvider";
import { ClaveIncorrecta, LIGA_API_URL, type LigaSeguida } from "@/lib/ligaViva";
import { hace } from "@/lib/formato";

const EXTENSION = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/extension-liga-fantasy.zip`;

/** Lo que llega detrás de # en la dirección. Se quita enseguida: son datos de un solo uso o privados. */
type Tipo = "invitacion" | "login" | "clave" | "liga";
type Entrada = { tipo: Tipo; valor: string } | null;

function leerEntrada(): Entrada {
  const m = location.hash.match(/^#(invitacion|login|clave|liga)=(.+)$/);
  if (!m) return null;
  history.replaceState(null, "", location.pathname);
  try {
    return { tipo: m[1] as Tipo, valor: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

function Paso({ titulo, hecho, children }: { titulo: string; hecho?: string | false | null; children: ReactNode }) {
  return (
    <section className={`${TARJETA} space-y-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-cifra text-2xl font-semibold">{titulo}</h2>
        {hecho && <span className="text-sm text-emerald-400">{hecho}</span>}
      </div>
      {children}
    </section>
  );
}

function Privacidad() {
  return (
    <ul className="list-outside list-disc space-y-1 pl-4 text-sm text-neutral-300">
      <li>Entras en la página de LaLiga: ni esta web ni quien te invita ven tu contraseña.</li>
      <li>
        El servidor guarda un permiso para leer tu cuenta de LaLiga Fantasy: ligas, plantillas, mercado y saldo. La web
        solo lee; nunca puja, vende ni paga cláusulas.
      </li>
      <li>
        En la web, tus datos solo los ves tú. Pero el servidor es de quien te invita, y técnicamente podría acceder a lo
        guardado. Acepta solo si te fías.
      </li>
      <li>
        No es una app oficial. LaLiga podría cortar el acceso o, en el peor caso, tomar medidas con las cuentas que la
        usen.
      </li>
      <li>Puedes borrarlo todo cuando quieras desde esta página.</li>
    </ul>
  );
}

function Extension({ puesta }: { puesta: boolean }) {
  if (puesta) return <p className="text-sm text-emerald-400">La extensión está lista.</p>;
  return (
    <div className="space-y-2 text-sm text-neutral-300">
      <p>
        Necesitas un ordenador con Chrome y una pequeña extensión, solo para conectar. Después puedes quitarla y usar la
        web también en el móvil.
      </p>
      <ol className="list-outside list-decimal space-y-1 pl-5">
        <li>
          <a href={EXTENSION} download className="text-neutral-50 underline underline-offset-4">Descarga la extensión</a> y
          descomprímela.
        </li>
        <li>
          Abre <code className="rounded bg-neutral-800 px-1">chrome://extensions</code> y activa el <b>Modo de
          desarrollador</b>, arriba a la derecha.
        </li>
        <li>Pulsa <b>Cargar descomprimida</b> y elige la carpeta <b>extension</b>.</li>
        <li>Vuelve aquí y recarga la página.</li>
      </ol>
    </div>
  );
}

export default function CuentaPage() {
  const { clave, ligaId, ahora, invitado, guardarClave, salir, recargar } = useLiga();
  const [entrada, setEntrada] = useState<Entrada>(null);
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [disponibles, setDisponibles] = useState<LigaSeguida[] | null>(null);
  const [extension, setExtension] = useState(false);
  const [listo, setListo] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [mensaje, setMensaje] = useState<{ texto: string; mal: boolean } | null>(null);
  const [aMano, setAMano] = useState("");
  const [bot, setBot] = useState("");
  const personal = esPersonal(clave) ? clave : null;

  useEffect(() => {
    const mirar = () => {
      const e = leerEntrada();
      if (e) setEntrada(e);
    };
    mirar();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setListo(true);
    // La extensión se anuncia un poco después de cargar la página.
    const t = setInterval(() => setExtension(document.documentElement.dataset.extensionLiga === "1"), 500);
    window.addEventListener("hashchange", mirar);
    return () => {
      clearInterval(t);
      window.removeEventListener("hashchange", mirar);
    };
  }, []);

  const leerCuenta = useCallback(async () => {
    if (!personal) return;
    try {
      const c = await cuentaDe(personal).estado();
      setCuenta(c);
      setDisponibles(c.conectado ? await cuentaDe(personal).ligas() : null);
    } catch (e) {
      if (e instanceof ClaveIncorrecta) salir();
      setMensaje({ texto: e instanceof Error ? e.message : "Error desconocido", mal: true });
    }
  }, [personal, salir]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    leerCuenta();
    // Al volver del login, hecho en otra pestaña.
    window.addEventListener("focus", leerCuenta);
    return () => window.removeEventListener("focus", leerCuenta);
  }, [leerCuenta]);

  /** Una cosa a la vez, con su aviso de espera y de error. */
  const hacer = async (que: string, tarea: () => Promise<string | void>) => {
    setOcupado(que);
    setMensaje(null);
    try {
      const texto = await tarea();
      if (texto) setMensaje({ texto, mal: false });
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : "Error desconocido", mal: true });
    } finally {
      setOcupado("");
    }
  };

  const terminar = useCallback(
    async (direccion: string) => {
      setOcupado("Conectando con LaLiga…");
      setMensaje(null);
      try {
        await cuentaDe(personal!).terminarLogin(direccion);
        setAMano("");
        setMensaje({ texto: "Cuenta conectada. Ahora elige tus ligas.", mal: false });
        await leerCuenta();
      } catch (e) {
        setMensaje({ texto: e instanceof Error ? e.message : "Error desconocido", mal: true });
      } finally {
        setOcupado("");
      }
    },
    [personal, leerCuenta]
  );

  // La extensión vuelve aquí con el login hecho.
  useEffect(() => {
    if (entrada?.tipo !== "login" || !personal) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntrada(null);
    terminar(entrada.valor);
  }, [entrada, personal, terminar]);

  // El enlace de una liga entra directo, salvo que aquí ya haya una cuenta: se perdería su clave.
  // `ligaId` es null hasta que se ha leído el navegador.
  useEffect(() => {
    if (entrada?.tipo !== "liga" || ligaId === null || (clave && !esInvitado(clave)) || !esInvitado(entrada.valor)) return;
    if (entrada.valor !== clave) guardarClave(entrada.valor);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntrada(null);
  }, [entrada, clave, ligaId, guardarClave]);

  const avisos = (
    <div role="status" className="space-y-3 empty:hidden">
      {ocupado && <p className="text-sm text-neutral-300">{ocupado}</p>}
      {mensaje && (mensaje.mal ? <Aviso tono="error">{mensaje.texto}</Aviso> : <p className="text-sm text-emerald-400">{mensaje.texto}</p>)}
    </div>
  );

  if (!listo) return null;
  if (!LIGA_API_URL) return <Aviso>Falta conectar esta web con LaLiga Fantasy.</Aviso>;

  if (entrada?.tipo === "invitacion" && !personal) {
    const aceptar = () =>
      hacer("Creando tu cuenta…", async () => {
        const { clave: nueva } = await aceptarInvitacion(entrada.valor);
        guardarClave(nueva);
        setEntrada(null);
        return "Cuenta creada en este navegador.";
      });
    return (
      <div className="max-w-xl space-y-5">
        <Titulo ahora={ahora}>Te han invitado</Titulo>
        <p className="text-neutral-300">
          Conecta tu cuenta de LaLiga Fantasy y verás qué rivales puedes robar, a quién vender, por quién pujar y cuánto
          dinero tienen los demás.
        </p>
        <section className={`${TARJETA} space-y-3`}>
          <h2 className="font-medium">Antes de aceptar</h2>
          <Privacidad />
        </section>
        {avisos}
        <button type="button" disabled={!!ocupado} onClick={aceptar} className={BOTON}>Aceptar la invitación</button>
      </div>
    );
  }

  if (entrada?.tipo === "liga") {
    if (!clave) return null;
    return (
      <div className="max-w-xl space-y-5">
        <Titulo ahora={ahora}>Ya tienes acceso aquí</Titulo>
        <p className="text-neutral-300">
          Este enlace enseña una liga sin cuenta, y este navegador ya tiene una, que ve más cosas. No hace falta que lo uses.
        </p>
        <Link href="/inteligencia" onClick={() => setEntrada(null)} className={`${BOTON} inline-block`}>Seguir con mi cuenta</Link>
        <p className="text-sm text-neutral-400">
          Si aun así quieres usarlo, sal primero de tu cuenta en esta misma página y vuelve a abrirlo.
        </p>
      </div>
    );
  }

  if (entrada?.tipo === "clave" && esPersonal(entrada.valor) && entrada.valor !== clave) {
    return (
      <div className="max-w-xl space-y-5">
        <Titulo ahora={ahora}>Usar tu cuenta aquí</Titulo>
        <p className="text-neutral-300">
          Este enlace abre una cuenta en este navegador. Sigue solo si lo has creado tú desde otro dispositivo.
        </p>
        <button
          type="button"
          onClick={() => {
            guardarClave(entrada.valor);
            setEntrada(null);
          }}
          className={BOTON}
        >
          Usar esta cuenta
        </button>
      </div>
    );
  }

  // El login de /admin también pasa por la extensión, pero se termina allí.
  if (!personal && entrada?.tipo === "login") {
    return (
      <div className="max-w-xl space-y-5">
        <Titulo ahora={ahora}>Login hecho</Titulo>
        <p className="text-neutral-300">
          Este navegador no tiene una cuenta de invitado. Si estabas en la página de administración, copia esta dirección y
          pégala allí. No la compartas con nadie.
        </p>
        <button
          type="button"
          onClick={() => hacer("", async () => { await navigator.clipboard.writeText(entrada.valor); return "Copiada."; })}
          className={BOTON}
        >
          Copiar la dirección
        </button>
        {avisos}
      </div>
    );
  }

  if (invitado) return <CuentaInvitado />;

  if (!personal) {
    return (
      <div className="max-w-xl space-y-5">
        <Titulo ahora={ahora}>Cuenta</Titulo>
        {avisos}
        {clave ? (
          <>
            <p className="text-neutral-300">
              Estás usando una clave de lectura. Esa cuenta se gestiona en la{" "}
              <a href={`${LIGA_API_URL}/admin`} className="text-neutral-50 underline underline-offset-4">página de administración</a>, y
              desde ahí también puedes compartir tu liga con un enlace.
            </p>
            <button type="button" onClick={salir} className={BOTON_SUAVE}>Quitar la clave de este navegador</button>
          </>
        ) : (
          <>
            <PedirClave />
            <p className="text-sm text-neutral-400">
              Si te han mandado una invitación personal, para conectar tu cuenta de LaLiga Fantasy, ábrela en un ordenador
              con Chrome.
            </p>
          </>
        )}
      </div>
    );
  }

  if (!cuenta) return <div className="space-y-5"><Titulo ahora={ahora}>Cuenta</Titulo>{avisos}{!mensaje && <Cargando que="tu cuenta" />}</div>;

  const mia = cuentaDe(personal);
  const entrar = () => {
    // La pestaña se abre ya: tras esperar, el navegador la bloquearía.
    const pestana = window.open("about:blank");
    hacer("Preparando el login…", async () => {
      try {
        const { url } = await mia.iniciarLogin();
        if (!pestana) throw new Error("El navegador ha bloqueado la pestaña. Permite las ventanas emergentes y repite.");
        pestana.opener = null;
        pestana.location.href = url;
      } catch (e) {
        pestana?.close();
        throw e;
      }
      return extension
        ? "Entra con tu cuenta en la pestaña nueva. Al acabar volverás aquí solo."
        : "Entra con tu cuenta en la pestaña nueva. Sin la extensión tendrás que copiar la dirección final a mano.";
    });
  };
  const seguir = (l: LigaSeguida) =>
    hacer(`Descargando ${l.nombre}… puede tardar medio minuto.`, async () => {
      await mia.seguir(l.id);
      try {
        await mia.actualizar(l.id);
      } finally {
        await leerCuenta();
        recargar();
      }
      return `${l.nombre} ya está en la web.`;
    });
  const quitar = (l: LigaSeguida) => {
    if (!confirm(`¿Dejar de seguir ${l.nombre} y borrar sus datos guardados?`)) return;
    hacer("Quitando…", async () => {
      await mia.quitar(l.id);
      await leerCuenta();
      recargar();
    });
  };
  const porAnadir = disponibles?.filter((l) => !cuenta.ligas.some((s) => s.id === l.id)) ?? [];

  return (
    <div className="max-w-2xl space-y-5">
      <Titulo ahora={ahora}>Hola, {cuenta.nombre}</Titulo>
      {avisos}
      {cuenta.loginCaducado && <Aviso>Tu sesión de LaLiga ha caducado: vuelve a conectarla.</Aviso>}
      {cuenta.enPausaHasta && <Aviso>LaLiga ha rechazado las últimas peticiones. Se volverá a probar en unas horas.</Aviso>}

      <Paso titulo="1. Conecta LaLiga Fantasy" hecho={cuenta.conectado && "Conectada"}>
        {!cuenta.conectado && (
          <>
            <Extension puesta={extension} />
            <button type="button" disabled={!!ocupado} onClick={entrar} className={BOTON}>Entrar en LaLiga</button>
            <details className="text-sm text-neutral-400">
              <summary className="w-fit py-1 hover:text-neutral-100">Hacerlo sin extensión</summary>
              <form
                className="space-y-2 pt-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (aMano.trim()) terminar(aMano.trim());
                }}
              >
                <p>
                  Pulsa «Entrar en LaLiga» y, antes de escribir nada en la pestaña nueva, abre ahí las herramientas de
                  desarrollo (F12, o Cmd+Opt+I en Mac), pestaña Network, y marca Preserve log. Entra con tu cuenta. En la
                  última fila <b>authresp</b>, copia entero el valor de <b>Location</b>, que empieza por authredirect://.
                </p>
                <textarea value={aMano} onChange={(e) => setAMano(e.target.value)} rows={3} aria-label="Dirección final" className={`${CONTROL} h-auto py-2`} />
                <button disabled={!!ocupado} className={BOTON_SUAVE}>Conectar</button>
              </form>
            </details>
          </>
        )}
      </Paso>

      {cuenta.conectado && (
        <Paso titulo="2. Elige tus ligas" hecho={cuenta.ligas.length > 0 && `${cuenta.ligas.length} de 2`}>
          <ul className="divide-y divide-neutral-800">
            {cuenta.ligas.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="truncate">{l.nombre}</div>
                  <div className={`text-sm ${l.ultimoError ? "text-amber-300" : "text-neutral-400"}`}>
                    {l.ultimoError ?? (l.ultimaActualizacion ? `Datos de ${hace(ahora - Date.parse(l.ultimaActualizacion))}` : "Sin datos todavía")}
                  </div>
                </div>
                <button type="button" disabled={!!ocupado} onClick={() => quitar(l)} className={BOTON_SUAVE}>Quitar</button>
              </li>
            ))}
            {cuenta.ligas.length < 2 &&
              porAnadir.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-neutral-300">{l.nombre}</span>
                  <button type="button" disabled={!!ocupado} onClick={() => seguir(l)} className={BOTON_SUAVE}>Añadir</button>
                </li>
              ))}
          </ul>
          {disponibles?.length === 0 && <p className="text-sm text-neutral-400">Esta cuenta no tiene ligas de Primera.</p>}
          {cuenta.ligas.length > 0 && (
            <>
              <p className="text-sm text-neutral-400">
                Se actualizan cada media hora. Los saldos de los rivales salen cuando se descarga todo el historial: puede
                tardar unas horas.
              </p>
              <Link href="/inteligencia" className={`${BOTON} inline-block`}>Ver qué hacer ahora</Link>
            </>
          )}
        </Paso>
      )}

      {cuenta.ligas.length > 0 && (
        <Paso titulo="3. Avisos en el móvil" hecho={cuenta.avisos && `Activados para ${cuenta.avisos}`}>
          <p className="text-sm text-neutral-300">
            Un mensaje de Telegram unos 5 minutos antes de que se abra la cláusula de un rival, solo si te llega el saldo y
            se espera ganar dinero en 7 días. También antes de que te puedan quitar a un jugador que a un rival le
            convenga pagar, para que lo blindes.
          </p>
          {cuenta.ultimoFalloAviso && <Aviso>El último aviso no llegó: {cuenta.ultimoFalloAviso}</Aviso>}
          {cuenta.avisos ? (
            <button
              type="button"
              disabled={!!ocupado}
              onClick={() => hacer("Quitando…", async () => { await mia.quitarAvisos(); await leerCuenta(); })}
              className={BOTON_SUAVE}
            >
              Quitar avisos
            </button>
          ) : !bot ? (
            <button
              type="button"
              disabled={!!ocupado}
              onClick={() => hacer("Preparando el bot…", async () => setBot((await mia.iniciarAvisos()).url))}
              className={BOTON_SUAVE}
            >
              Activar avisos
            </button>
          ) : (
            <ol className="list-outside list-decimal space-y-3 pl-5 text-sm">
              <li>
                <a href={bot} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Abre el bot en Telegram</a> y
                pulsa <b>Iniciar</b>.
              </li>
              <li>
                <button
                  type="button"
                  disabled={!!ocupado}
                  onClick={() =>
                    hacer("Comprobando…", async () => {
                      const { nombre } = await mia.terminarAvisos();
                      setBot("");
                      await leerCuenta();
                      return `Avisos activados para ${nombre}. Mira Telegram: tienes un mensaje.`;
                    })
                  }
                  className={BOTON_SUAVE}
                >
                  Ya lo he pulsado
                </button>
              </li>
            </ol>
          )}
        </Paso>
      )}

      {cuenta.enlaces && cuenta.ligas.length > 0 && (
        <Paso titulo="Comparte tu liga">
          <p className="text-sm text-neutral-300">
            Los demás mánagers pueden verla desde el móvil, sin conectar nada: abren el enlace y eligen su equipo. No ven tu
            saldo, tus pujas ni tus ofertas. Sí ven los mismos consejos que tú, incluido a quién robarte.
          </p>
          <ul className="divide-y divide-neutral-800">
            {cuenta.ligas.map((l) => {
              const url = cuenta.enlaces?.[l.id];
              const copiar = (texto: string) => navigator.clipboard.writeText(texto);
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">{l.nombre}</span>
                  <span className="flex flex-wrap gap-2">
                    {!url ? (
                      <button
                        type="button"
                        disabled={!!ocupado}
                        onClick={() => hacer("Creando el enlace…", async () => { await mia.compartir(l.id); await leerCuenta(); return "Enlace creado. Cópialo y pásalo a tu liga."; })}
                        className={BOTON_SUAVE}
                      >
                        Crear enlace
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => hacer("", async () => { await copiar(url); return "Enlace copiado."; })} className={BOTON_SUAVE}>
                          Copiar enlace
                        </button>
                        <button
                          type="button"
                          disabled={!!ocupado}
                          onClick={() => {
                            if (!confirm("¿Dejar de compartir? Quien use el enlace dejará de entrar.")) return;
                            hacer("Quitando…", async () => { await mia.dejarDeCompartir(l.id); await leerCuenta(); return "El enlace ya no funciona."; });
                          }}
                          className={BOTON_SUAVE}
                        >
                          Dejar de compartir
                        </button>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Paso>
      )}

      <Paso titulo="Usarla en otro dispositivo">
        <p className="text-sm text-neutral-300">
          Tu cuenta vive en este navegador. Para abrirla en el móvil, mándate este enlace. Quien lo tenga entra en tu cuenta,
          así que no lo compartas.
        </p>
        <button
          type="button"
          onClick={() =>
            hacer("", async () => {
              await navigator.clipboard.writeText(`${location.origin}${location.pathname}#clave=${personal}`);
              return "Enlace copiado.";
            })
          }
          className={BOTON_SUAVE}
        >
          Copiar mi enlace
        </button>
      </Paso>

      <Paso titulo="Tus datos">
        <Privacidad />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={salir} className={BOTON_SUAVE}>Salir en este navegador</button>
          <button
            type="button"
            disabled={!!ocupado}
            onClick={() => {
              if (!confirm("¿Borrar tu cuenta y todo lo guardado? Para volver necesitarás otra invitación.")) return;
              hacer("Borrando…", async () => {
                await mia.borrar();
                salir();
                return "Cuenta borrada.";
              });
            }}
            className="rounded-lg border border-red-400/50 px-3 py-2 text-sm text-red-300 hover:bg-red-400/10"
          >
            Borrar mi cuenta
          </button>
        </div>
      </Paso>
    </div>
  );
}
