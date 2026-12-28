import type { ReactNode } from "react";
import AbrirApp from "@/components/AbrirApp";
import Dato from "@/components/Dato";
import HistoricoValor from "@/components/HistoricoValor";
import Rendimiento from "@/components/Rendimiento";
import { Barra, Desplegable, Etiqueta, FILAS, Importe, Info, Jugador, useVerMas, type Tono } from "@/components/Ui";
import { ESTADOS, clubCorto, fechaHora, pct } from "@/lib/formato";
import type { Consejo, Contexto, Desbloqueo, Inteligencia, Plan } from "@/lib/inteligencia";
import type { Rendimiento as DatosRendimiento } from "@/lib/rendimiento";
import { textoRestante, type Tendencia } from "@/lib/robos";

const TONO_PARTIDO: Record<string, Tono> = { favorable: "bien", normal: "neutro", "difícil": "mal" };
const sinSigno = (n: number) => pct(n).replace("+", "");

function ProximoPartido({ c, ahora }: { c: Contexto; ahora: number }) {
  if (!c.proximo) return null;
  const { rival, casa, fecha } = c.proximo;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-300">
      <span>{casa ? "En casa ante" : "Fuera ante"} {clubCorto(rival)}, en {textoRestante(Date.parse(fecha) - ahora)}</span>
      {c.dificultad && <Etiqueta tono={TONO_PARTIDO[c.dificultad]}>{c.dificultad}</Etiqueta>}
      {c.puntos !== null && <span className="text-neutral-400">{c.puntos.toLocaleString("es-ES", { maximumFractionDigits: 1 })} pts esperados</span>}
    </p>
  );
}

export const Motivos = ({ children }: { children: ReactNode }) => (
  <ul className="list-outside list-disc space-y-1 pl-4 text-sm text-neutral-300 marker:text-neutral-500">{children}</ul>
);

/** `clausula`: la que tiene hoy, si es de alguien de la liga. */
export type Historico = { t: Tendencia | null; clausula?: number };

function FilaConsejo({ c, ahora, rendimiento, historico }: { c: Consejo; ahora: number; rendimiento: DatosRendimiento | null; historico: Historico }) {
  const { estado } = c.contexto;
  return (
    <li>
      <Desplegable
        resumen={
          <Jugador nombre={c.nombre} posicion={c.posicion} junto={
              c.adelantado ? <Etiqueta tono="fuerte">{c.adelantado.puntos} pts en J{c.adelantado.jornada}</Etiqueta>
              : estado && estado !== "ok" ? <Etiqueta tono="cuidado">{ESTADOS[estado] ?? estado}</Etiqueta>
              : undefined
            }>
            <span className="whitespace-normal text-neutral-300">{c.accion || (c.club ? clubCorto(c.club) : "Revisa tu alineación")}</span>
          </Jugador>
        }
      >
        {c.motivos.length > 0 && <Motivos>{c.motivos.map((m) => <li key={m}>{m}</li>)}</Motivos>}
        <div className="grid grid-cols-3 gap-3">
          {c.datos.map(([titulo, n]) => <Dato key={titulo} titulo={titulo}><Importe n={n} /></Dato>)}
        </div>
        {!!c.riesgo?.length && (
          <div className="space-y-2">
            <h3 className="text-sm text-neutral-400">Si te lo quedas</h3>
            <ul className="space-y-2 text-sm">
              {c.riesgo.map((r) => (
                <li key={r.dias} className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <span><b>{sinSigno(r.prob)}</b> de que baje en {r.dias} días</span>
                    <span className="text-neutral-400">mal caso: <span className="text-red-300"><Importe n={-r.perdida} /></span></span>
                  </div>
                  <Barra n={r.prob} className="bg-red-400" />
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* El partido adelantado ya está en los motivos. */}
        <Rendimiento r={rendimiento && c.adelantado ? { ...rendimiento, adelantados: [] } : rendimiento} />
        <ProximoPartido c={c.contexto} ahora={ahora} />
        <HistoricoValor {...historico} />
        <AbrirApp />
      </Desplegable>
    </li>
  );
}

const ICONOS: Record<string, ReactNode> = {
  escudo: <path d="M12 3 5 6v5c0 4.5 2.9 8.3 7 10 4.1-1.7 7-5.5 7-10V6l-7-3Z" />,
  candado: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  vender: <path d="M12 4v13m0 0-5-5m5 5 5-5M5 21h14" />,
  pujar: <path d="M12 20V7m0 0-5 5m5-5 5 5M5 3h14" />,
  robar: <path d="M4 12h15m0 0-5-5m5 5-5 5" />,
  estrella: <path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8Z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  cruz: <path d="M12 6v12M6 12h12" />,
  cambio: <path d="M4 8h14m0 0-3-3m3 3-3 3M20 16H6m0 0 3-3m-3 3 3 3" />,
  reloj: <path d="M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />,
};

/** Un grupo de cosas que hacer: icono, título y las primeras filas. */
export function Seccion({ icono, titulo, ayuda, urgente, n, nota, children }: { icono: keyof typeof ICONOS; titulo: string; ayuda: ReactNode; /** Lo que se puede perder va en ámbar. */ urgente?: boolean; n: number; nota?: ReactNode; children: (limite: number) => ReactNode }) {
  const [limite, verMas] = useVerMas(4);
  return (
    <section className="space-y-1">
      <div className="flex items-center gap-3">
        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${urgente ? "bg-amber-300/15 text-amber-300" : "bg-neutral-800 text-neutral-200"}`}>
          <svg viewBox="0 0 24 24" aria-hidden className="size-5 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.75]">{ICONOS[icono]}</svg>
        </span>
        <h2 className="font-cifra text-xl font-semibold">{titulo}</h2>
        {n > 0 && <span className="text-sm tabular-nums text-neutral-400">{n}</span>}
        <span className="ml-auto"><Info titulo={titulo}>{ayuda}</Info></span>
      </div>
      {n > 0 && (
        <div className={FILAS}>
          <ul className="divide-y divide-neutral-800">{children(limite)}</ul>
          {verMas(n)}
        </div>
      )}
      {nota && <p className="px-4 pt-1 text-sm text-neutral-300">{nota}</p>}
    </section>
  );
}

export const FilasConsejo = ({ lista, limite, ahora, rendimiento, historico }: { lista: Consejo[]; limite: number; ahora: number; rendimiento: (id: string) => DatosRendimiento | null; historico: (id: string) => Historico }) =>
  lista.slice(0, limite).map((c) => <FilaConsejo key={c.id} c={c} ahora={ahora} rendimiento={rendimiento(c.id)} historico={historico(c.id)} />);

export function FilaPlan({ p, disponible, enNegativo, limite }: { p: Plan; disponible: number; enNegativo: boolean; limite: Inteligencia["limite"] }) {
  const { robo, venta } = p;
  const nombres = venta.ventas.map((v) => v.jugador.nombre).join(", ");
  return (
    <li>
      <Desplegable
        resumen={
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium">{robo ? `Roba a ${robo.nombre}` : "Vuelve a cero"}</div>
              <div className="text-sm text-neutral-300">Vende a {nombres}</div>
            </div>
            {robo && <span className="shrink-0 font-cifra text-xl font-semibold text-emerald-400"><Importe n={p.gana} signo /></span>}
          </div>
        }
      >
        {robo && (
          <div className="grid grid-cols-3 gap-3">
            <Dato titulo="Cláusula"><Importe n={robo.precio} /></Dato>
            <Dato titulo="Venta en 7 d"><Importe n={robo.meta} /></Dato>
            <Dato titulo="Ganas"><Importe n={p.gana} /></Dato>
          </div>
        )}
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          {venta.ventas.map((v) => (
            <div key={v.jugador.id} className="contents">
              <dt className="truncate text-neutral-300">{v.jugador.nombre}</dt>
              <dd className="text-right"><Importe n={v.cobro} /></dd>
            </div>
          ))}
          <div className="contents font-semibold">
            <dt className="border-t border-neutral-700 pt-1">Reúnes</dt>
            <dd className="border-t border-neutral-700 pt-1 text-right"><Importe n={venta.reunes} /></dd>
          </div>
        </dl>
        <Motivos>
          {disponible < 0 && robo && <li><Importe n={-disponible} /> son para {enNegativo ? "salir del negativo" : "cubrir tus pujas pendientes, por si las ganas todas"}</li>}
          {!robo && limite && (
            <li>
              Hasta el {fechaHora(limite.jornada)}.{" "}
              {limite.ultimaOferta ? `Las últimas ofertas de LaLiga llegan el ${fechaHora(limite.ultimaOferta)}` : "Ya no llegan más ofertas de LaLiga antes"}
            </li>
          )}
          {robo && <li>Es de {robo.equipo}, {robo.abre ? `y se abre el ${fechaHora(robo.abre)}` : "con la cláusula abierta"}</li>}
          <li>
            {venta.coste > 0
              ? <>Dejas de ganar unos <Importe n={venta.coste} /> con los que vendes, en 14 días</>
              : <>Los que vendes bajarían <Importe n={-venta.coste} /> en 14 días</>}
          </li>
          {robo?.avisos.map((a) => <li key={a}>{a}</li>)}
        </Motivos>
        <AbrirApp />
      </Desplegable>
    </li>
  );
}

const RIESGO: Record<NonNullable<Desbloqueo["riesgo"]>, [string, Tono]> = { alto: ["Riesgo alto", "cuidado"], bajo: ["Riesgo bajo", "neutro"] };
/** Con plan, qué hacer; sin él, cuánto peligro corre. */
const etiquetaDe = ({ plan, riesgo }: Desbloqueo): [string, Tono] | null =>
  plan === "blindar" ? ["Blíndalo", "bien"] : plan === "subir" ? ["Sin blindaje", "cuidado"] : riesgo && RIESGO[riesgo];

export const FilaDesbloqueo = ({ d }: { d: Desbloqueo }) => {
  const etiqueta = etiquetaDe(d);
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <p className="truncate font-medium">{d.nombre}</p>
        <p className="text-sm text-neutral-400">{fechaHora(d.robable)} · <Importe n={d.clausula} /></p>
      </div>
      {etiqueta && <Etiqueta tono={etiqueta[1]}>{etiqueta[0]}</Etiqueta>}
    </li>
  );
};
