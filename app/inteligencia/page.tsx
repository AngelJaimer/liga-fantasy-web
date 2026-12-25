"use client";

import { useEffect, useMemo, useState } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import EstadoLiga from "@/components/EstadoLiga";
import MiDinero from "@/components/MiDinero";
import PerfilesRivales from "@/components/PerfilesRivales";
import { Aviso, Explicacion, Importe, Jugador, REJILLA, Segmentos, TARJETA, Titulo } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { fechaHora, pct } from "@/lib/formato";
import { analizar, type Consejo, type Contexto, type Desbloqueo, type Partidos } from "@/lib/inteligencia";
import { cargarPartidos } from "@/lib/ligaViva";
import { margenDeuda } from "@/lib/pagadores";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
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

const PLAN = { blindar: "Blíndalo", subir: "Sin blindaje para él", nada: "Sin peligro claro" };

function Desbloqueos({ lista }: { lista: Desbloqueo[] }) {
  return (
    <section className="space-y-3 pt-2">
      <div>
        <h2 className="font-cifra text-2xl font-semibold">Próximos desbloqueos</h2>
        <p className="max-w-prose text-sm text-neutral-400">
          Los tuyos que te podrán quitar en los próximos 7 días, y desde cuándo.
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

const PESTANAS = [["hacer", "Qué hacer"], ["rivales", "Rivales"]] as const;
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
    id: "vender", corto: "Vender", titulo: "Ponlos en el mercado",
    explicacion: "Tuyos que no están a la venta y pierden valor, rinden mal o ya no juegan en LaLiga.",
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
  const { datos, proy, sinProyecciones, ahora, miEquipo } = liga;
  const [partidos, setPartidos] = useState<Partidos | null>(null);
  const [pestana, setPestana] = usePestana(IDS, "hacer");
  const [sinPartidos, setSinPartidos] = useState(false);

  useEffect(() => {
    cargarPartidos().then(setPartidos, () => setSinPartidos(true));
  }, []);

  // El saldo solo se conoce para el equipo de la cuenta conectada.
  const disponible = datos?.miEquipo?.id === miEquipo ? (datos?.miEquipo?.disponible ?? null) : null;
  const deudaMaxima = margenDeuda(datos?.equipos.find((e) => e.id === miEquipo)?.valor) ?? 0;
  const ideas = useMemo(
    () => (datos && miEquipo ? analizar(datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima) : null),
    [datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima]
  );
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  const enNegativo = datos?.miEquipo?.id === miEquipo && (datos?.miEquipo?.saldo ?? 0) < 0;
  const avisos = [
    // Con el valor del equipo ya lo dice el recuadro del dinero.
    disponible !== null && disponible < 0 && !deudaMaxima &&
      "Tienes el saldo en negativo: si sigue así al empezar la jornada, no puntúas.",
    enNegativo && !!ideas?.sinBlindaje.length &&
      `En negativo no puedes subir cláusulas, y los blindajes que te quedan (${ideas.blindajesLibres ?? "2 como mucho"}) no llegan para ${ideas.sinBlindaje.join(", ")}. Vende antes de que se abran si quieres protegerlos.`,
    cerrada && `No se pueden pagar cláusulas hasta que empiece la jornada: faltan ${textoRestante(cerrada - ahora)}.`,
    datos && miEquipo && disponible === null &&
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
          {pestana === "hacer" && miEquipo === datos.miEquipo?.id && <MiDinero datos={datos} />}
        </>
      )}

      {pestana === "rivales" && datos && liga.clave && (
        <PerfilesRivales key={liga.ligaId} datos={datos} clave={liga.clave} ligaId={liga.ligaId ?? ""} partidos={partidos} miEquipo={miEquipo} ahora={ahora} />
      )}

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
          {ideas.desbloqueos.length > 0 && <Desbloqueos lista={ideas.desbloqueos} />}
          {sinIdeas.length > 0 && (
            <section className="pt-2 text-sm text-neutral-400">
              <h2 className="font-medium text-neutral-200">Sin nada que hacer</h2>
              <ul className="mt-1 list-outside list-disc space-y-0.5 pl-4">
                {sinIdeas.map((x) => (
                  <li key={x.id}>{x.vacio}</li>
                ))}
              </ul>
            </section>
          )}
          <Explicacion titulo="Qué tiene en cuenta">
            <p>
              Son estimaciones propias según valor, rendimiento, próximo rival y saldo. No conocen las alineaciones ni
              las noticias de última hora.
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
