"use client";

import { useMemo, useState } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import DatoProyeccion from "@/components/DatoProyeccion";
import EstadoLiga from "@/components/EstadoLiga";
import SaldosRivales from "@/components/SaldosRivales";
import HistoricoValor from "@/components/HistoricoValor";
import { ESTADOS, colorCambio, eur, fechaHora, pct } from "@/lib/formato";
import { useLiga } from "@/lib/useLiga";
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
    <div className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium truncate">{j.nombre}</div>
          <div className="text-xs text-neutral-500">
            {j.club ?? "—"} · {j.posicion ?? "—"} · de {dueno}
            {j.estado && j.estado !== "ok" && (
              <span className="text-amber-400"> · {ESTADOS[j.estado] ?? j.estado}</span>
            )}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] uppercase text-neutral-500">Recuperar en 14 d</div>
          <div className="text-lg font-semibold">{prob(r.prob14)}</div>
          <div className="text-xs text-neutral-400">En 7 d: {prob(r.prob7)}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <Dato titulo="Cláusula">{eur(r.clausula)}</Dato>
        <Dato titulo="Valor hoy">
          {eur(j.valor)} <span className={`text-xs ${colorCambio(r.cambioDiario)}`}>{pct(r.cambioDiario, 1)}</span>
        </Dato>
        <Dato titulo="Cláusula vs. valor">{pct(r.sobrecoste)}</Dato>
        <DatoProyeccion p={r.proyeccion} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={abre ? "text-amber-300" : "text-emerald-400"}>
          {abre ? `Se abre en ${textoRestante(abre - ahora)}` : "Cláusula abierta"}
        </span>
        {m !== null && (
          <span className="text-neutral-400">
            Margen a 14 d: <span className={colorCambio(m)}>{eur(m)}</span>
          </span>
        )}
        <button
          type="button"
          aria-expanded={abierto}
          onClick={() => setAbierto(!abierto)}
          className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-200 shrink-0"
        >
          {abierto ? "Cerrar" : "Detalle"}
        </button>
      </div>
      {abierto && <Detalle r={r} />}
    </div>
  );
}

type Pestana = "robos" | "cuenta" | "saldos" | "tabla";
const PESTANAS: [Pestana, string][] = [
  ["robos", "Buscar robos"],
  ["cuenta", "Cuenta atrás"],
  ["saldos", "Saldos"],
  ["tabla", "Clasificación"],
];

export default function LigaPage() {
  const liga = useLiga();
  const { datos, proy, sinProyecciones, ahora, miEquipo } = liga;
  const [pestana, setPestana] = useState<Pestana>("robos");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Omit<Filtros, "miEquipo">>({
    posicion: "",
    clausulaMax: null,
    probMin: 0,
    abreEnDias: null,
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{datos?.liga ?? "Mi liga"}</h1>
        <p className="text-neutral-400 text-sm mt-1">
          {datos
            ? `Datos de LaLiga Fantasy de ${fechaHora(Date.parse(datos.actualizadoEn))}.`
            : "Plantillas, cláusulas y clasificación reales de la liga."}
        </p>
      </div>

      <EstadoLiga liga={liga} />

      {datos && (
        <>
          {cerrada && (
            <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-3 text-amber-200 text-sm">
              No se pueden pagar cláusulas hasta que empiece la jornada: faltan{" "}
              {textoRestante(cerrada - ahora)}.
            </p>
          )}
          <div className="flex gap-1 overflow-x-auto" role="group" aria-label="Vista">
            {PESTANAS.map(([id, nombre]) => (
              <button
                key={id}
                type="button"
                aria-pressed={pestana === id}
                onClick={() => setPestana(id)}
                className={`rounded-md px-3 py-2 text-sm shrink-0 ${
                  pestana === id ? "bg-emerald-600 text-white font-semibold" : "bg-neutral-900 text-neutral-300"
                }`}
              >
                {nombre}
              </button>
            ))}
          </div>

          {pestana === "robos" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg border border-neutral-800 p-3">
                <Campo titulo="Mi equipo">
                  <select className={CONTROL} value={miEquipo} onChange={(e) => liga.elegirEquipo(e.target.value)}>
                    <option value="">Elige el tuyo</option>
                    {datos.equipos.map((e) => (
                      <option key={e.id} value={e.id}>{e.nombre}</option>
                    ))}
                  </select>
                </Campo>
                <Campo titulo="Cláusula máxima (M€)">
                  <input
                    className={CONTROL}
                    type="number"
                    min="0"
                    inputMode="decimal"
                    placeholder="Sin límite"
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
                <Campo titulo="Prob. de recuperar en 14 d">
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
                <Campo titulo="Ordenar por">
                  <select className={CONTROL} value={f.orden} onChange={(e) => cambiar({ orden: e.target.value as Orden })}>
                    <option value="prob">Prob. de recuperar</option>
                    <option value="margen">Margen a 14 días</option>
                    <option value="sobrecoste">Cláusula vs. valor</option>
                    <option value="clausula">Cláusula más barata</option>
                  </select>
                </Campo>
              </div>
              <p className="text-xs text-neutral-500">
                Recuperar = que el valor llegue a lo que pagas de cláusula en algún momento de esos
                14 días (lo que dura el bloqueo de una cláusula) o 7 días. La probabilidad y la proyección son estimaciones propias según lo que hicieron
                esta temporada los jugadores con un cambio diario parecido. No tienen en cuenta
                lesiones ni partidos.
              </p>
              {sinProyecciones && (
                <p className="text-sm text-amber-300">No se pudieron cargar las proyecciones.</p>
              )}
              <p className="text-sm text-neutral-400">{robos.length} jugadores</p>
              {robos.slice(0, limite).map((r) => (
                <TarjetaRobo
                  key={r.jugador.id}
                  r={r}
                  ahora={ahora}
                  dueno={duenos.get(r.jugador.equipoId) ?? "—"}
                />
              ))}
              {robos.length > limite && (
                <button
                  type="button"
                  onClick={() => setLimite(limite + POR_PAGINA)}
                  className="w-full rounded-md bg-neutral-800 px-4 py-2 text-sm"
                >
                  Ver más
                </button>
              )}
            </div>
          )}

          {pestana === "cuenta" && (
            <ul className="divide-y divide-neutral-800 rounded-lg border border-neutral-800">
              {bloqueados.length === 0 && (
                <li className="p-4 text-sm text-neutral-500">No hay cláusulas bloqueadas.</li>
              )}
              {bloqueados.map(({ jugador: j, abre }) => (
                <li key={j.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{j.nombre}</div>
                    <div className="text-xs text-neutral-500">
                      de {duenos.get(j.equipoId) ?? "—"} · cláusula {eur(j.clausula)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold tabular-nums">{textoRestante(abre - ahora)}</div>
                    <div className="text-xs text-neutral-500">{fechaHora(abre)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {pestana === "saldos" && <SaldosRivales datos={datos} miEquipo={datos.miEquipo?.id ?? miEquipo} ahora={ahora} />}

          {pestana === "tabla" && (
            <ol className="divide-y divide-neutral-800 rounded-lg border border-neutral-800">
              {datos.equipos.map((e, i) => (
                <li key={e.id} className="flex items-center gap-3 p-3">
                  <span className="text-neutral-500 w-6">{e.posicion ?? i + 1}</span>
                  <span className="font-medium truncate flex-1">{e.nombre}</span>
                  <span className="tabular-nums">{e.puntos ?? "—"} pts</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
