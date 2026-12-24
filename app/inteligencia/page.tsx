"use client";

import { useEffect, useMemo, useState } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import PerfilesRivales from "@/components/PerfilesRivales";
import EstadoLiga from "@/components/EstadoLiga";
import { ESTADOS, eur, fechaHora } from "@/lib/formato";
import { analizar, type Consejo, type Contexto, type Partidos } from "@/lib/inteligencia";
import { cargarPartidos } from "@/lib/ligaViva";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { useLiga } from "@/lib/useLiga";

const COLOR = { favorable: "text-emerald-400", normal: "text-neutral-300", "difícil": "text-red-400" };

function ProximoPartido({ c, ahora }: { c: Contexto; ahora: number }) {
  if (!c.proximo) return <p className="text-xs text-neutral-500">Sin próximo partido conocido.</p>;
  const { rival, casa, fecha } = c.proximo;
  return (
    <p className="text-xs text-neutral-400">
      Próximo: {rival} ({casa ? "en casa" : "fuera"}), en {textoRestante(Date.parse(fecha) - ahora)}
      {c.dificultad && <span className={COLOR[c.dificultad]}> · {c.dificultad}</span>}
      {c.puntos !== null && (
        <> · {c.puntos.toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos esperados si juega</>
      )}
    </p>
  );
}

function TarjetaConsejo({ c, ahora }: { c: Consejo; ahora: number }) {
  const { estado } = c.contexto;
  return (
    <li className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 space-y-2">
      <div>
        <div className="font-medium">{c.nombre}</div>
        <div className="text-xs text-neutral-500">
          {c.club ?? "—"} · {c.posicion ?? "—"}
          {estado && estado !== "ok" && (
            <span className="text-amber-400"> · {ESTADOS[estado] ?? estado}</span>
          )}
        </div>
      </div>
      {c.accion && <p className="text-sm font-semibold text-emerald-300">{c.accion}</p>}
      {c.motivos.length > 0 && (
        <ul className="list-disc list-outside pl-4 text-sm text-neutral-300 space-y-0.5">
          {c.motivos.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
        {c.datos.map(([titulo, n]) => (
          <Dato key={titulo} titulo={titulo}>{eur(n)}</Dato>
        ))}
      </div>
      <ProximoPartido c={c.contexto} ahora={ahora} />
    </li>
  );
}

function Seccion({
  titulo,
  explicacion,
  vacio,
  consejos,
  ahora,
}: {
  titulo: string;
  explicacion: string;
  vacio: string;
  consejos: Consejo[];
  ahora: number;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">
          {titulo} <span className="text-neutral-500 font-normal">({consejos.length})</span>
        </h2>
        <p className="text-xs text-neutral-500">{explicacion}</p>
      </div>
      {consejos.length === 0 ? (
        <p className="text-sm text-neutral-500">{vacio}</p>
      ) : (
        <ul className="space-y-3">
          {consejos.map((c) => (
            <TarjetaConsejo key={c.id} c={c} ahora={ahora} />
          ))}
        </ul>
      )}
    </section>
  );
}

export default function InteligenciaPage() {
  const liga = useLiga();
  const { datos, proy, sinProyecciones, ahora, miEquipo } = liga;
  const [partidos, setPartidos] = useState<Partidos | null>(null);
  const [pestana, setPestana] = useState<"hacer" | "rivales">("hacer");
  const [sinPartidos, setSinPartidos] = useState(false);

  useEffect(() => {
    cargarPartidos().then(setPartidos, () => setSinPartidos(true));
  }, []);

  // El saldo solo se conoce para el equipo de la cuenta conectada.
  const disponible = datos?.miEquipo?.id === miEquipo ? (datos?.miEquipo?.disponible ?? null) : null;
  const ideas = useMemo(
    () => (datos && miEquipo ? analizar(datos, miEquipo, disponible, proy, partidos, ahora) : null),
    [datos, miEquipo, disponible, proy, partidos, ahora]
  );
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  const avisos = [
    disponible !== null && disponible < 0 &&
      "Tienes el saldo en negativo: si sigue así al empezar la jornada, no puntúas.",
    cerrada && `No se pueden pagar cláusulas hasta que empiece la jornada: faltan ${textoRestante(cerrada - ahora)}.`,
    datos && miEquipo && disponible === null &&
      "No se conoce el saldo de este equipo: las recomendaciones no tienen en cuenta si te llega.",
    datos && !datos.mercado && "No se pudo leer el mercado: faltan las pujas y las ventas.",
    sinProyecciones && "No se pudieron cargar las proyecciones de valor.",
    sinPartidos && "No se pudieron cargar los partidos ni el rendimiento.",
  ].filter((t): t is string => !!t);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          Liga Intelligence <span className="text-sm font-normal text-amber-300">*beta</span>
        </h1>
        <p className="text-neutral-400 text-sm mt-1">
          Qué hacer ahora con tu equipo
          {datos && `, con datos de ${fechaHora(Date.parse(datos.actualizadoEn))}`}.
        </p>
        <p className="text-neutral-500 text-xs mt-2">
          *Beta: son estimaciones propias según valor, rendimiento, próximo rival y saldo. No conocen
          las alineaciones ni las noticias de última hora.
        </p>
      </div>

      <EstadoLiga liga={liga} />

      {datos && (
        <div className="flex gap-2">
          {([["hacer", "Qué hacer"], ["rivales", "Rivales"]] as const).map(([id, nombre]) => (
            <button
              key={id}
              type="button"
              aria-pressed={pestana === id}
              onClick={() => setPestana(id)}
              className={`rounded-md px-3 py-2 text-sm ${
                pestana === id ? "bg-emerald-600 text-white font-semibold" : "bg-neutral-900 text-neutral-300"
              }`}
            >
              {nombre}
            </button>
          ))}
        </div>
      )}
      {datos && (
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-neutral-800 p-3">
          <Campo titulo="Mi equipo">
            <select className={CONTROL} value={miEquipo} onChange={(e) => liga.elegirEquipo(e.target.value)}>
              <option value="">Elige el tuyo</option>
              {datos.equipos.map((e) => (
                <option key={e.id} value={e.id}>{e.nombre}</option>
              ))}
            </select>
          </Campo>
          <Dato titulo="Saldo disponible">
            <span className="font-semibold">{eur(disponible)}</span>
          </Dato>
        </div>
      )}
      {pestana === "hacer" && avisos.map((t) => (
        <p key={t} className="rounded-lg border border-amber-900 bg-amber-950/30 p-3 text-amber-200 text-sm">
          {t}
        </p>
      ))}

      {pestana === "rivales" && datos && liga.clave && (
        <PerfilesRivales datos={datos} clave={liga.clave} ligaId={liga.ligaId ?? ""} partidos={partidos} miEquipo={miEquipo} ahora={ahora} />
      )}
      {pestana === "hacer" && ideas && (
        <>
          <Seccion
            titulo="Sube estas cláusulas"
            explicacion="Tuyos con la cláusula abierta, o que se abre en las próximas 24 horas, que a un rival le saldría rentable y podría pagar."
            vacio="Ninguna cláusula tuya corre peligro claro en las próximas 24 horas."
            consejos={ideas.clausulas}
            ahora={ahora}
          />
          <Seccion
            titulo="Ponlos en el mercado"
            explicacion="Tuyos que no están a la venta y pierden valor, rinden mal o ya no juegan en LaLiga."
            vacio="No hay nadie que convenga vender."
            consejos={ideas.vender}
            ahora={ahora}
          />
          <Seccion
            titulo="Puja por ellos"
            explicacion="Los vende LaLiga, están a tu alcance y se espera que suban de valor en 14 días."
            vacio="LaLiga no vende a nadie que te puedas permitir y vaya a subir."
            consejos={ideas.pujar}
            ahora={ahora}
          />
          <Seccion
            titulo="Róbalos por la cláusula"
            explicacion="Los vende otro mánager, tienen la cláusula abierta y en 7 días se espera que valgan más de lo que pagas."
            vacio="Ningún jugador en venta por otro mánager sale rentable en 7 días."
            consejos={ideas.robar}
            ahora={ahora}
          />
          <Seccion
            titulo="Fichajes por rendimiento"
            explicacion="Mejorarían tu equipo en el próximo partido, por mercado o pagando la cláusula, y te los puedes permitir."
            vacio="Nadie a tu alcance mejora claramente lo que tienes."
            consejos={ideas.fichar}
            ahora={ahora}
          />
          {ideas.bajas.length > 0 && (
            <Seccion
              titulo="Bajas y dudas"
              explicacion="Revisa tu alineación antes de la jornada."
              vacio=""
              consejos={ideas.bajas}
              ahora={ahora}
            />
          )}
        </>
      )}
    </div>
  );
}
