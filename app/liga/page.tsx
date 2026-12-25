"use client";

import { useMemo, useState } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import EstadoLiga from "@/components/EstadoLiga";
import HistoricoValor from "@/components/HistoricoValor";
import MiDinero from "@/components/MiDinero";
import SaldosRivales from "@/components/SaldosRivales";
import { Aviso, BOTON_SUAVE, Cambio, Explicacion, Importe, Jugador, REJILLA, Segmentos, TARJETA, Titulo, ValorFuturo } from "@/components/Ui";
import { colorCambio, corto, eur, fechaHora } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import {
  abreEn,
  buscarRobos,
  cuentaAtras,
  margen,
  textoRestante,
  ventanaCerradaHasta,
  type Filtros,
  type Orden,
  type Robo,
} from "@/lib/robos";
import { usePestana } from "@/lib/usePestana";

const POR_PAGINA = 30;

const prob = (n: number | null) => {
  if (n === null) return "Sin dato";
  if (n >= 1) return "100%";
  const v = Math.round(n * 100);
  return v < 1 ? "<1%" : v > 99 ? ">99%" : `${v}%`;
};

function Detalle({ r }: { r: Robo }) {
  return (
    <div className="space-y-2">
      <HistoricoValor t={r.tendencia} clausula={r.clausula}>
        <Dato titulo="Cláusula exacta">{eur(r.clausula)}</Dato>
        <Dato titulo="Valor exacto">{eur(r.jugador.valor)}</Dato>
        <Dato titulo="Puntos (media)">
          {r.jugador.puntos ?? "—"} ({r.jugador.media?.toFixed(1).replace(".", ",") ?? "—"})
        </Dato>
      </HistoricoValor>
      {r.casos > 0 && r.sobrecoste > 0 && (
        <p className="text-xs text-neutral-500">
          Estimado con {r.casos.toLocaleString("es-ES")} casos de esta temporada con un cambio
          diario parecido.
        </p>
      )}
    </div>
  );
}

function TarjetaRobo({ r, dueno, ahora }: { r: Robo; dueno: string; ahora: number }) {
  const [abierto, setAbierto] = useState(false);
  const j = r.jugador;
  const abre = abreEn(j, ahora);
  const m = margen(r);
  return (
    <li className={`${TARJETA} space-y-4`}>
      <div className="flex items-start justify-between gap-3">
        <Jugador nombre={j.nombre} club={j.club} posicion={j.posicion} estado={j.estado}>
          {" "}· {dueno}
        </Jugador>
        <div className="shrink-0 text-right">
          <div className="font-cifra text-2xl font-semibold leading-none tabular-nums">{prob(r.prob14)}</div>
          <div className="mt-1 text-xs text-neutral-400">recuperas en 14 d</div>
          <div className="text-xs text-neutral-400">en 7 d, {prob(r.prob7)}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Dato titulo="Cláusula">
          <Importe n={r.clausula} />
          <span className="block text-xs text-neutral-400">
            {r.pagaras > r.clausula * 1.01
              ? `al abrirse, unos ${corto(r.pagaras)}`
              : r.sobrecoste > 0.005 ? `${Math.round(r.sobrecoste * 100)}% sobre valor` : "igual que su valor"}
          </span>
        </Dato>
        <Dato titulo="Valor hoy">
          <Importe n={j.valor} />
          <span className="block"><Cambio n={r.cambioDiario} /></span>
        </Dato>
        <Dato titulo="En 14 días">
          <ValorFuturo p={r.proyeccion} />
        </Dato>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-3 text-sm">
        <div>
          <span className={abre ? "text-amber-300" : "text-emerald-400"}>
            {abre ? `Se abre en ${textoRestante(abre - ahora)}` : "Cláusula abierta"}
          </span>
          {m !== null && (
            <span className="block text-neutral-400">
              Margen a 14 d: <span className={colorCambio(m)}>{corto(m)}</span>
            </span>
          )}
        </div>
        <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)} className={BOTON_SUAVE}>
          {abierto ? "Cerrar" : "Detalle"}
        </button>
      </div>
      {abierto && <Detalle r={r} />}
    </li>
  );
}

const PESTANAS = [
  ["robos", "Robos"],
  ["cuenta", "Cuenta atrás"],
  ["saldos", "Saldos"],
  ["tabla", "Clasificación"],
] as const;
const IDS = PESTANAS.map(([id]) => id);
const SIN_FILTROS = { posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null };

export default function LigaPage() {
  const liga = useLiga();
  const { datos, proy, sinProyecciones, ahora, miEquipo } = liga;
  const [pestana, setPestana] = usePestana(IDS, "robos");
  const [filtrando, setFiltrando] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Omit<Filtros, "miEquipo">>({
    ...SIN_FILTROS,
    orden: "prob",
  });

  const cambiar = (cambio: Partial<Filtros>) => {
    setLimite(POR_PAGINA);
    setF((a) => ({ ...a, ...cambio }));
  };

  const duenos = useMemo(() => new Map(datos?.equipos.map((e) => [e.id, e.nombre])), [datos]);
  const robos = useMemo(
    () => (datos ? buscarRobos(datos, proy, { ...f, miEquipo }, ahora) : []),
    [datos, proy, f, miEquipo, ahora]
  );
  const bloqueados = useMemo(() => (datos ? cuentaAtras(datos, ahora) : []), [datos, ahora]);
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;

  const activos = [f.posicion, f.clausulaMax, f.probMin, f.abreEnDias].filter((x) => x !== "" && x !== null && x !== 0).length
    + (f.abreEnDias === 0 ? 1 : 0);
  const lider = Math.max(0, ...(datos?.equipos.map((e) => e.puntos ?? 0) ?? []));
  const propio = datos?.miEquipo?.id;

  return (
    <div className="space-y-5">
      <Titulo actualizado={datos?.actualizadoEn} ahora={ahora}>Mi liga</Titulo>
      <EstadoLiga />

      {datos && (
        <>
          <Segmentos opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
          {cerrada && (
            <Aviso>
              No se pueden pagar cláusulas hasta que empiece la jornada: faltan {textoRestante(cerrada - ahora)}.
            </Aviso>
          )}

          {pestana === "robos" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <Campo titulo="Para el equipo">
                  <select className={CONTROL} value={miEquipo} onChange={(e) => liga.elegirEquipo(e.target.value)}>
                    <option value="">Elige el tuyo</option>
                    {datos.equipos.map((e) => (
                      <option key={e.id} value={e.id}>{e.nombre}</option>
                    ))}
                  </select>
                </Campo>
                <Campo titulo="Ordenar por">
                  <select className={CONTROL} value={f.orden} onChange={(e) => cambiar({ orden: e.target.value as Orden })}>
                    <option value="prob">Recuperar en 14 d</option>
                    <option value="margen">Margen a 14 d</option>
                    <option value="sobrecoste">Cláusula vs. valor</option>
                    <option value="clausula">Más baratos</option>
                  </select>
                </Campo>
                <button
                  type="button"
                  aria-expanded={filtrando}
                  onClick={() => setFiltrando(!filtrando)}
                  className={`${BOTON_SUAVE} col-span-2 md:hidden`}
                >
                  {filtrando ? "Ocultar filtros" : "Filtros"}{activos > 0 && ` (${activos})`}
                </button>
                <div className={`${filtrando ? "grid" : "hidden"} col-span-2 grid-cols-2 gap-3 md:contents`}>
                  <Campo titulo="Cláusula máxima (M€)">
                    <input
                      className={CONTROL}
                      type="number"
                      min="0"
                      inputMode="decimal"
                      placeholder="Sin límite"
                      value={f.clausulaMax === null ? "" : f.clausulaMax / 1e6}
                      onChange={(e) => cambiar({ clausulaMax: e.target.value ? Number(e.target.value) * 1e6 : null })}
                    />
                  </Campo>
                  <Campo titulo="Posición">
                    <select className={CONTROL} value={f.posicion} onChange={(e) => cambiar({ posicion: e.target.value })}>
                      <option value="">Todas</option>
                      {["Portero", "Defensa", "Centrocampista", "Delantero"].map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </Campo>
                  <Campo titulo="Recuperar en 14 d">
                    <select className={CONTROL} value={f.probMin} onChange={(e) => cambiar({ probMin: Number(e.target.value) })}>
                      <option value={0}>Cualquiera</option>
                      <option value={0.25}>25% o más</option>
                      <option value={0.5}>50% o más</option>
                      <option value={0.75}>75% o más</option>
                    </select>
                  </Campo>
                  <Campo titulo="Cláusula abierta">
                    <select
                      className={CONTROL}
                      value={f.abreEnDias ?? ""}
                      onChange={(e) => cambiar({ abreEnDias: e.target.value === "" ? null : Number(e.target.value) })}
                    >
                      <option value="">Da igual</option>
                      <option value={0}>Ya</option>
                      <option value={1}>En 24 horas</option>
                      <option value={7}>En 7 días</option>
                    </select>
                  </Campo>
                </div>
              </div>
              {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones.</Aviso>}
              <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-neutral-400">
                <p>
                  {robos.length} jugadores
                  {activos > 0 && (
                    <button type="button" onClick={() => cambiar(SIN_FILTROS)} className="ml-2 py-1 text-neutral-100 underline underline-offset-4">
                      Quitar filtros
                    </button>
                  )}
                </p>
                <Explicacion>
                  <p>
                    Recuperar es que el valor llegue a lo que pagas de cláusula en algún momento de los 14 días que
                    dura el bloqueo, o en 7. La probabilidad y la proyección son estimaciones propias, según lo que
                    hicieron esta temporada los jugadores con un cambio diario parecido. No tienen en cuenta lesiones
                    ni partidos.
                  </p>
                </Explicacion>
              </div>
              <ul className={REJILLA}>
                {robos.slice(0, limite).map((r) => (
                  <TarjetaRobo key={r.jugador.id} r={r} ahora={ahora} dueno={duenos.get(r.jugador.equipoId) ?? "—"} />
                ))}
              </ul>
              {robos.length > limite && (
                <button type="button" onClick={() => setLimite(limite + POR_PAGINA)} className={`${BOTON_SUAVE} w-full`}>
                  Ver más
                </button>
              )}
            </div>
          )}

          {pestana === "cuenta" && (
            <ul className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/60">
              {bloqueados.length === 0 && (
                <li className="p-4 text-sm text-neutral-400">No hay cláusulas bloqueadas.</li>
              )}
              {bloqueados.map(({ jugador: j, abre }) => (
                <li key={j.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <Jugador nombre={j.nombre} posicion={j.posicion}>
                    {j.equipoId === propio ? <span className="text-neutral-100">Tuyo</span> : (duenos.get(j.equipoId) ?? "—")} ·{" "}
                    <Importe n={j.clausula} />
                  </Jugador>
                  <div className="shrink-0 text-right">
                    <div className={`font-cifra text-xl font-semibold tabular-nums ${abre - ahora < 86_400_000 ? "text-amber-300" : ""}`}>
                      {textoRestante(abre - ahora)}
                    </div>
                    <div className="text-xs text-neutral-400">{fechaHora(abre)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {pestana === "saldos" && (
            <div className="space-y-4">
              <MiDinero datos={datos} />
              <SaldosRivales datos={datos} miEquipo={propio ?? miEquipo} ahora={ahora} />
            </div>
          )}

          {pestana === "tabla" && (
            <ol className="divide-y divide-neutral-800 rounded-xl border border-neutral-800 bg-neutral-900/60">
              {datos.equipos.map((e, i) => (
                <li key={e.id} className={`flex items-center gap-3 px-4 py-3 ${e.id === propio ? "bg-neutral-800" : ""}`}>
                  <span className="w-6 font-cifra text-xl font-semibold text-neutral-400">{e.posicion ?? i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {e.nombre}
                    {e.id === propio && <span className="ml-2 text-sm font-normal text-neutral-300">Tú</span>}
                    {e.valor != null && <span className="block text-sm font-normal text-neutral-400">Equipo de <Importe n={e.valor} /></span>}
                  </span>
                  <span className="text-right">
                    <span className="font-cifra text-xl font-semibold tabular-nums">{e.puntos ?? "—"}</span>
                    <span className="block text-xs tabular-nums text-neutral-400">
                      {e.puntos === null ? "" : e.puntos === lider ? "líder" : `a ${lider - e.puntos} del líder`}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
