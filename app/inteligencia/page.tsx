"use client";

import { useEffect, useMemo, useState } from "react";
import Bloqueado from "@/components/Bloqueado";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import EstadoLiga from "@/components/EstadoLiga";
import EstiloRiesgo from "@/components/EstiloRiesgo";
import MiDinero from "@/components/MiDinero";
import PerfilesRivales from "@/components/PerfilesRivales";
import SaldosRivales from "@/components/SaldosRivales";
import { Aviso, Explicacion, Importe, Jugador, REJILLA, Segmentos, TARJETA, Titulo } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { ESTILOS, type Estilo } from "@/lib/estilos";
import { fechaHora, hace, pct } from "@/lib/formato";
import { alineacionesDe, analizar, type Consejo, type Contexto, type Desbloqueo, type Inteligencia, type Partidos, type Plan } from "@/lib/inteligencia";
import { cargarAlineaciones, cargarPartidos, type FicheroAlineaciones } from "@/lib/ligaViva";
import { margenDeuda } from "@/lib/pagadores";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { useGuardado } from "@/lib/useGuardado";
import { usePestana } from "@/lib/usePestana";

const COLOR = { favorable: "text-emerald-400", normal: "text-neutral-300", "difícil": "text-red-400" };

function ProximoPartido({ c, ahora }: { c: Contexto; ahora: number }) {
  if (!c.proximo) return <p className="text-sm text-neutral-400">Sin próximo partido conocido.</p>;
  const { rival, casa, fecha } = c.proximo;
  return (
    <p className="border-t border-neutral-800 pt-3 text-sm text-neutral-400">
      Próximo: {rival} ({casa ? "en casa" : "fuera"}), en {textoRestante(Date.parse(fecha) - ahora)}
      {c.dificultad && <span className={COLOR[c.dificultad]}> · {c.dificultad}</span>}
      {c.puntos !== null && (
        <> · {c.puntos.toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos esperados si juega</>
      )}
      {c.titular !== null && (
        <span className={c.titular >= 0.7 ? "text-emerald-400" : c.titular < 0.4 ? "text-red-400" : "text-neutral-300"}>
          {" "}· {pct(c.titular).replace("+", "")} de ser titular
        </span>
      )}
    </p>
  );
}

function TarjetaConsejo({ c, ahora }: { c: Consejo; ahora: number }) {
  return (
    <li className={`${TARJETA} space-y-3`}>
      <Jugador nombre={c.nombre} club={c.club} posicion={c.posicion} estado={c.contexto.estado} />
      {c.accion && <p className="font-semibold">{c.accion}</p>}
      {c.motivos.length > 0 && (
        <ul className="list-outside list-disc space-y-0.5 pl-4 text-sm text-neutral-300">
          {c.motivos.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-3 gap-3">
        {c.datos.map(([titulo, n]) => (
          <Dato key={titulo} titulo={titulo}><Importe n={n} /></Dato>
        ))}
      </div>
      {!!c.riesgo?.length && (
        <div className="rounded-lg bg-neutral-950/60 p-3 text-sm">
          <h3 className="text-neutral-400">Riesgo si te lo quedas</h3>
          <ul className="mt-1 space-y-0.5">
            {c.riesgo.map((r) => (
              <li key={r.dias}>
                En {r.dias} días, <span className="font-medium">{pct(r.prob, 0).replace("+", "")}</span> de que baje; en el peor
                10% de los casos perderías <span className="font-medium text-red-300"><Importe n={r.perdida} /></span> o más
              </li>
            ))}
          </ul>
        </div>
      )}
      <ProximoPartido c={c.contexto} ahora={ahora} />
    </li>
  );
}

function TarjetaPlan({ p, disponible, limite }: { p: Plan; disponible: number; limite: Inteligencia["limite"] }) {
  const { robo, venta } = p;
  return (
    <li className={`${TARJETA} space-y-3`}>
      {robo && <Jugador nombre={robo.nombre} club={robo.club} posicion={robo.posicion} estado={null} />}
      <p className="font-semibold">
        Vende a {venta.ventas.map((v) => v.jugador.nombre).join(", ")}{" "}
        {robo ? <>y paga su cláusula: <Importe n={robo.precio} /></> : "para volver a cero"}
      </p>
      <ul className="list-outside list-disc space-y-0.5 pl-4 text-sm text-neutral-300">
        <li>
          Reúnes unos <Importe n={venta.reunes} />
          {disponible < 0 && robo && <>; <Importe n={-disponible} /> son para salir del negativo</>}
        </li>
        {!robo && limite && (
          <li>
            Tienes hasta el {fechaHora(limite.jornada)}, cuando empieza la jornada.{" "}
            {limite.ultimaOferta
              ? `Las últimas ofertas de LaLiga antes llegan el ${fechaHora(limite.ultimaOferta)}`
              : "Ya no llegan más ofertas de LaLiga antes"}
          </li>
        )}
        {robo && <li>Se lo quitas a {robo.equipo}, {robo.abre ? `desde el ${fechaHora(robo.abre)}` : "cuando quieras"}</li>}
        <li>
          {venta.coste > 0
            ? <>Esas ventas te hacen perder unos <Importe n={venta.coste} /> de subida en 14 días</>
            : <>Se espera que bajen <Importe n={-venta.coste} /> en 14 días: mejor venderlos ya</>}
        </li>
        {robo?.avisos.map((a) => <li key={a}>{a}</li>)}
      </ul>
      {robo && (
        <div className="grid grid-cols-3 gap-3">
          <Dato titulo="Cláusula"><Importe n={robo.precio} /></Dato>
          <Dato titulo={`Lo venderías en ${robo.dias} d`}><Importe n={robo.meta} /></Dato>
          <Dato titulo="Ganas"><Importe n={p.gana} /></Dato>
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-neutral-300">A quién vender y por cuánto</summary>
        <ul className="divide-y divide-neutral-800">
          {venta.ventas.map((v) => (
            <li key={v.jugador.id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">{v.jugador.nombre}</span>
              <span className="shrink-0"><Importe n={v.cobro} /></span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

const PLAN = { blindar: "Blíndalo", subir: "Sin blindaje para él", nada: "Sin peligro claro" };

function Desbloqueos({ lista }: { lista: Desbloqueo[] }) {
  return (
    <section className="space-y-3 pt-2">
      <div>
        <h2 className="font-cifra text-2xl font-semibold">Próximos desbloqueos</h2>
        <p className="max-w-prose text-sm text-neutral-400">
          Los tuyos que te podrán quitar en los próximos días, y desde cuándo.
        </p>
      </div>
      <ul className={`${TARJETA} divide-y divide-neutral-800 py-1`}>
        {lista.map((d) => (
          <li key={d.id} className="flex items-baseline justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium">{d.nombre}</p>
              <p className="text-sm text-neutral-400">{fechaHora(d.robable)}</p>
            </div>
            <div className="shrink-0 text-right">
              <p><Importe n={d.clausula} /></p>
              <p className={`text-sm ${d.plan === "subir" ? "text-amber-300" : d.plan === "blindar" ? "text-emerald-400" : "text-neutral-400"}`}>
                {PLAN[d.plan]}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const IDS_ESTILO = Object.keys(ESTILOS) as Estilo[];
const PESTANAS = [["hacer", "Qué hacer"], ["rivales", "Rivales"], ["saldos", "Saldos"]] as const;
const IDS = PESTANAS.map(([id]) => id);

type Lista = "blindar" | "clausulas" | "vender" | "pujar" | "robar" | "fichar" | "bajas";
/** Por urgencia: primero lo que puedes perder. */
const SECCIONES: { id: Lista; corto: string; titulo: string; explicacion: string; vacio: string }[] = [
  {
    id: "blindar", corto: "Blindar", titulo: "Blinda a estos",
    explicacion: "Los que más perderías si te los quitan. Blindar es gratis y vale también en negativo, pero no se puede hasta que acaban sus 14 días de bloqueo.",
    vacio: "Nadie a quien blindar en las próximas 24 horas.",
  },
  {
    id: "clausulas", corto: "Subir cláusula", titulo: "Sube estas cláusulas",
    explicacion: "Tuyos con la cláusula abierta, o que se abre en las próximas 24 horas, que a un rival le saldría rentable y podría pagar. También los que van a bajar de valor y conviene fijar por 1 €.",
    vacio: "Ninguna cláusula tuya corre peligro claro en las próximas 24 horas ni hace falta fijarla.",
  },
  {
    id: "vender", corto: "Vender", titulo: "Vende a estos",
    explicacion: "Tuyos que pierden valor, rinden mal o ya no juegan en LaLiga, y las ofertas que conviene aceptar o esperar.",
    vacio: "No hay nadie que convenga vender.",
  },
  {
    id: "pujar", corto: "Pujar", titulo: "Puja por ellos",
    explicacion: "Los vende LaLiga, están a tu alcance y se espera que suban de valor en 14 días.",
    vacio: "LaLiga no vende a nadie que te puedas permitir y vaya a subir.",
  },
  {
    id: "robar", corto: "Robar", titulo: "Róbalos por la cláusula",
    explicacion: "Los vende otro mánager, tienen la cláusula abierta y en 7 días se espera que valgan más de lo que pagas.",
    vacio: "Ningún jugador en venta por otro mánager sale rentable en 7 días.",
  },
  {
    id: "fichar", corto: "Mejorar once", titulo: "Fichajes por rendimiento",
    explicacion: "Mejorarían tu equipo en el próximo partido, por mercado o pagando la cláusula, y te los puedes permitir.",
    vacio: "Nadie a tu alcance mejora claramente lo que tienes.",
  },
  {
    id: "bajas", corto: "Bajas y dudas", titulo: "Bajas y dudas",
    explicacion: "Revisa tu alineación antes de la jornada.",
    vacio: "No tienes lesionados, sancionados ni dudas.",
  },
];

export default function InteligenciaPage() {
  const liga = useLiga();
  const { datos, proy, sinProyecciones, ahora, miEquipo, invitado } = liga;
  const propio = datos?.miEquipo?.id ?? "";
  const [partidos, setPartidos] = useState<Partidos | null>(null);
  const [pestana, setPestana] = usePestana(IDS, "hacer");
  const [sinPartidos, setSinPartidos] = useState(false);
  const [estilo, setEstilo] = useGuardado("liga-fantasy-estilo", IDS_ESTILO, "equilibrado");
  const [onces, setOnces] = useState<FicheroAlineaciones | null>(null);
  const [sinOnces, setSinOnces] = useState(false);

  useEffect(() => {
    cargarPartidos().then(setPartidos, () => setSinPartidos(true));
    cargarAlineaciones().then(setOnces, () => setSinOnces(true));
  }, []);

  // El saldo solo se conoce para el equipo de la cuenta conectada.
  const disponible = propio === miEquipo ? (datos?.miEquipo?.disponible ?? null) : null;
  const deudaMaxima = margenDeuda(datos?.equipos.find((e) => e.id === miEquipo)?.valor) ?? 0;
  const alineaciones = useMemo(() => alineacionesDe(onces, partidos, ahora), [onces, partidos, ahora]);
  const ideas = useMemo(
    () =>
      datos && miEquipo
        ? analizar(datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima, alineaciones, estilo)
        : null,
    [datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima, alineaciones, estilo]
  );
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  const enNegativo = propio === miEquipo && (datos?.miEquipo?.saldo ?? 0) < 0;
  const avisos = [
    // Con el valor del equipo ya lo dice el recuadro del dinero.
    disponible !== null && disponible < 0 && !deudaMaxima &&
      "Tienes el saldo en negativo: si sigue así al empezar la jornada, no puntúas.",
    enNegativo && !!ideas?.sinBlindaje.length &&
      `En negativo no puedes subir cláusulas, y los blindajes que te quedan (${ideas.blindajesLibres ?? "2 como mucho"}) no llegan para ${ideas.sinBlindaje.slice(0, 3).join(", ")}${ideas.sinBlindaje.length > 3 ? ` y ${ideas.sinBlindaje.length - 3} más` : ""}. Si quieres protegerlos, vende y vuelve a cero antes de que se abran.`,
    cerrada && `No se pueden pagar cláusulas hasta que empiece la jornada: faltan ${textoRestante(cerrada - ahora)}.`,
    // Quien entra con el enlace ya lo lee donde puede escribirlo.
    datos && miEquipo && disponible === null && !(invitado && miEquipo === propio) &&
      "No se conoce el saldo de este equipo: las recomendaciones no tienen en cuenta si te llega.",
    datos && !datos.mercado && "No se pudo leer el mercado: faltan las pujas y las ventas.",
    sinProyecciones && "No se pudieron cargar las proyecciones de valor.",
    sinPartidos && "No se pudieron cargar los partidos ni el rendimiento.",
  ].filter((t): t is string => !!t);

  const conIdeas = ideas ? SECCIONES.filter((x) => ideas[x.id].length > 0) : [];
  const sinIdeas = ideas ? SECCIONES.filter((x) => ideas[x.id].length === 0) : [];

  return (
    <div className="space-y-5">
      <Titulo beta actualizado={datos?.actualizadoEn} ahora={ahora}>Liga Intelligence</Titulo>
      <EstadoLiga />

      {datos && (
        <>
          <Segmentos opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
          {/* Los saldos son siempre los que ve tu equipo: no dependen del que se elija para mirar. */}
          {pestana !== "saldos" && (!invitado || propio) && (
            <div className="grid grid-cols-2 items-end gap-4 sm:max-w-md">
              <Campo titulo="Para el equipo">
                <select className={CONTROL} value={miEquipo} onChange={(e) => liga.elegirEquipo(e.target.value)}>
                  <option value="">Elige el tuyo</option>
                  {datos.equipos.map((e) => (
                    <option key={e.id} value={e.id}>{e.nombre}</option>
                  ))}
                </select>
              </Campo>
            </div>
          )}
          {(pestana === "saldos" || (pestana === "hacer" && miEquipo === propio)) && <MiDinero datos={datos} pedirSaldo />}
          {pestana === "hacer" && ideas && <EstiloRiesgo estilo={estilo} onCambio={setEstilo} balance={ideas.balance} />}
        </>
      )}

      {pestana === "rivales" && datos && liga.clave && (
        <PerfilesRivales key={liga.ligaId} datos={datos} clave={liga.clave} ligaId={liga.ligaId ?? ""} partidos={partidos} miEquipo={miEquipo} ahora={ahora} />
      )}

      {pestana === "saldos" && datos && <SaldosRivales datos={datos} miEquipo={propio} ahora={ahora} />}

      {pestana === "hacer" && avisos.map((t) => <Aviso key={t}>{t}</Aviso>)}
      {pestana === "hacer" && ideas && (
        <>
          <nav aria-label="Resumen" className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {SECCIONES.map((x) => {
              const n = ideas[x.id].length;
              return (
                <button
                  key={x.id}
                  type="button"
                  disabled={n === 0}
                  onClick={() => document.getElementById(x.id)?.scrollIntoView({ behavior: "smooth" })}
                  className="rounded-xl border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-left enabled:hover:border-neutral-500 disabled:border-transparent"
                >
                  <span className={`block font-cifra text-2xl font-semibold leading-tight ${n ? "" : "text-neutral-500"}`}>{n}</span>
                  <span className="text-xs text-neutral-400">{x.corto}</span>
                </button>
              );
            })}
          </nav>
          {conIdeas.map((x) => (
            <section key={x.id} id={x.id} className="scroll-mt-20 space-y-3 pt-2">
              <div>
                <h2 className="font-cifra text-2xl font-semibold">{x.titulo}</h2>
                <p className="max-w-prose text-sm text-neutral-400">{x.explicacion}</p>
              </div>
              <ul className={REJILLA}>
                {ideas[x.id].map((c) => (
                  <TarjetaConsejo key={c.id} c={c} ahora={ahora} />
                ))}
              </ul>
            </section>
          ))}
          {ideas.planes.length > 0 && disponible !== null && (
            <section className="space-y-3 pt-2">
              <div>
                <h2 className="font-cifra text-2xl font-semibold">Vende para comprar mejor</h2>
                <p className="max-w-prose text-sm text-neutral-400">
                  Las cláusulas se pagan con saldo, sin deuda. Estos robos no te llegan hoy, pero sí vendiendo a los que
                  menos echarías de menos. Tu mejor once solo se toca si no basta con unos pocos suplentes.
                </p>
              </div>
              <ul className={REJILLA}>
                {ideas.planes.map((p) => (
                  <TarjetaPlan key={p.robo?.id ?? "cero"} p={p} disponible={disponible} limite={ideas.limite} />
                ))}
              </ul>
            </section>
          )}
          {ideas.desbloqueos.length > 0 && <Desbloqueos lista={ideas.desbloqueos} />}
          {invitado && miEquipo === propio && (
            <div className={REJILLA}>
              <Bloqueado titulo="Ofertas que recibes">
                Con tu cuenta conectada, verás cuáles te conviene aceptar y cuáles esperar, de LaLiga y de otros mánagers.
              </Bloqueado>
              <Bloqueado titulo="Avisos en el móvil">
                Un mensaje 5 minutos antes de que se abra un robo que puedes pagar, y otro antes de que te puedan quitar a
                alguien importante.
              </Bloqueado>
            </div>
          )}
          {sinIdeas.length > 0 && (
            <section className="pt-2 text-sm text-neutral-400">
              <h2 className="font-medium text-neutral-200">Sin nada que hacer</h2>
              <ul className="mt-1 list-outside list-disc space-y-0.5 pl-4">
                {sinIdeas.map((x) => (
                  <li key={x.id}>
                    {x.id !== "clausulas" || !enNegativo
                      ? x.vacio
                      : `En negativo no puedes subir cláusulas.${ideas.clausulasEnEspera.length ? ` Cuando vuelvas a cero, te convendría subir ${ideas.clausulasEnEspera.join(", ")}.` : ""}`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Explicacion titulo="Qué tiene en cuenta">
            <p>
              Son estimaciones propias según valor, rendimiento, próximo rival y saldo. No conocen las noticias de
              última hora.
            </p>
            <p>
              {onces
                ? `Alineaciones probables de FútbolFantasy, leídas ${hace(ahora - Date.parse(onces.actualizadoEn))}. Se revisan cada media hora cuando se acerca el partido.`
                : sinOnces ? "Ahora mismo no se pudieron leer las alineaciones probables." : "Cargando las alineaciones probables."}
            </p>
            <p>
              «Ahora te conviene» compara lo que ganarías comprando con toda la deuda y vendiendo antes de la jornada con
              lo que perderías si te quitan a los que se quedan sin blindaje. Quien suele robar en la primera hora cuenta
              el doble que los demás. Es orientativo.
            </p>
            <p>
              Tienes 2 blindajes por jornada, que vuelven al cerrarse, de madrugada
              {ideas.blindajesLibres !== null && `: te quedan ${ideas.blindajesLibres}`}
              {datos?.blindajes && `. En esta liga duran ${datos.blindajes.horas} horas`}. Las cláusulas no se pueden pagar
              desde 24 horas antes de cada jornada.
            </p>
          </Explicacion>
        </>
      )}
    </div>
  );
}
