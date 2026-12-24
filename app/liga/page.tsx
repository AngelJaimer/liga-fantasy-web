"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import GraficoValor, { fechaDe } from "@/components/GraficoValor";
import {
  ClaveIncorrecta,
  LIGA_API_URL,
  cargarLiga,
  cargarProyecciones,
  type DatosVivos,
} from "@/lib/ligaViva";
import {
  abreEn,
  buscarRobos,
  cuentaAtras,
  margen,
  textoRestante,
  ventanaCerradaHasta,
  type Filtros,
  type Orden,
  type Proyecciones,
  type Robo,
} from "@/lib/robos";

const CLAVE = "liga-fantasy-clave-lectura";
const MI_EQUIPO = "liga-fantasy-mi-equipo";
const REFRESCO_MS = 5 * 60_000;
const DATOS_VIEJOS_MS = 2 * 3_600_000;
const POR_PAGINA = 30;

const eur = (n: number | null) =>
  n === null
    ? "—"
    : n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pct = (n: number | null, d = 0) =>
  n === null ? "—" : `${n > 0 ? "+" : ""}${(n * 100).toFixed(d).replace(".", ",")}%`;
const prob = (n: number | null) => {
  if (n === null) return "Sin dato";
  if (n >= 1) return "100%";
  const v = Math.round(n * 100);
  return v < 1 ? "<1%" : v > 99 ? ">99%" : `${v}%`;
};
const color = (n: number | null) =>
  n === null || n === 0 ? "" : n > 0 ? "text-emerald-400" : "text-red-400";
const fechaHora = (ms: number) =>
  new Date(ms).toLocaleString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const CONTROL =
  "w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-neutral-100 outline-none focus:border-emerald-500";

function Dato({ titulo, children, clase = "" }: { titulo: string; children: ReactNode; clase?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-neutral-500">{titulo}</div>
      <div className={clase}>{children}</div>
    </div>
  );
}

function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-neutral-400">{titulo}</span>
      {children}
    </label>
  );
}

function Detalle({ r }: { r: Robo }) {
  const t = r.tendencia;
  if (!t) return <p className="text-sm text-neutral-500">Sin histórico de valor.</p>;
  const cambios = t.valores
    .map((v, i) => ({ v, i, dif: i ? v - t.valores[i - 1] : 0 }))
    .slice(1)
    .reverse()
    .slice(0, 10);
  return (
    <div className="grid gap-4 sm:grid-cols-2 pt-3 border-t border-neutral-800">
      <div className="space-y-2">
        <GraficoValor t={t} clausula={r.clausula} />
        <div className="grid grid-cols-2 gap-2 text-sm">
          <Dato titulo="Máx. temporada">{eur(t.max[0])}</Dato>
          <Dato titulo="Mín. temporada">{eur(t.min[0])}</Dato>
          <Dato titulo="Prob. en 14 días">{prob(r.prob14)}</Dato>
          <Dato titulo="Puntos (media)">
            {r.jugador.puntos ?? "—"} ({r.jugador.media?.toFixed(1).replace(".", ",") ?? "—"})
          </Dato>
        </div>
        {r.casos > 0 && r.sobrecoste > 0 && (
          <p className="text-xs text-neutral-500">
            Estimado con {r.casos.toLocaleString("es-ES")} casos de esta temporada con un cambio
            diario parecido.
          </p>
        )}
      </div>
      <table className="w-full text-xs tabular-nums self-start">
        <thead className="text-neutral-500">
          <tr>
            <th className="text-left font-normal py-1">Fecha</th>
            <th className="text-right font-normal">Cambio</th>
            <th className="text-right font-normal">Valor</th>
          </tr>
        </thead>
        <tbody>
          {cambios.map((c) => (
            <tr key={c.i} className="border-t border-neutral-800/60">
              <td className="py-1">{fechaDe(t, c.i)}</td>
              <td className={`text-right ${color(c.dif)}`}>
                {c.dif > 0 ? "+" : ""}
                {c.dif.toLocaleString("es-ES")}
              </td>
              <td className="text-right">{c.v.toLocaleString("es-ES")}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
          <div className="text-[10px] uppercase text-neutral-500">Recuperar en 30 d</div>
          <div className="text-lg font-semibold">{prob(r.prob30)}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <Dato titulo="Cláusula">{eur(r.clausula)}</Dato>
        <Dato titulo="Valor hoy">
          {eur(j.valor)} <span className={`text-xs ${color(r.cambioDiario)}`}>{pct(r.cambioDiario, 1)}</span>
        </Dato>
        <Dato titulo="Cláusula vs. valor">{pct(r.sobrecoste)}</Dato>
        <Dato titulo="Proyección 30 d">{eur(r.proyeccion30)}</Dato>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={abre ? "text-amber-300" : "text-emerald-400"}>
          {abre ? `Se abre en ${textoRestante(abre - ahora)}` : "Cláusula abierta"}
        </span>
        {m !== null && (
          <span className="text-neutral-400">
            Margen estimado: <span className={color(m)}>{eur(m)}</span>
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

const ESTADOS: Record<string, string> = {
  injured: "Lesionado",
  doubtful: "Duda",
  suspended: "Sancionado",
  out_of_league: "Fuera de LaLiga",
};

type Pestana = "robos" | "cuenta" | "tabla";
const PESTANAS: [Pestana, string][] = [
  ["robos", "Buscar robos"],
  ["cuenta", "Cuenta atrás"],
  ["tabla", "Clasificación"],
];

function PedirClave({ error, onClave }: { error: string | null; onClave: (c: string) => void }) {
  const [valor, setValor] = useState("");
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (valor.trim()) onClave(valor.trim());
  };
  return (
    <form
      onSubmit={enviar}
      className="max-w-sm space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/40 p-4"
    >
      <Campo titulo="Clave de lectura (distinta de la contraseña de la web)">
        <input
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          autoComplete="off"
          className={CONTROL}
        />
      </Campo>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
        Ver datos
      </button>
    </form>
  );
}

export default function LigaPage() {
  const [clave, setClave] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosVivos | null>(null);
  const [proy, setProy] = useState<Proyecciones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sinProyecciones, setSinProyecciones] = useState(false);
  const [ahora, setAhora] = useState(0);
  const [pestana, setPestana] = useState<Pestana>("robos");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Filtros>({
    miEquipo: "",
    posicion: "",
    clausulaMax: null,
    probMin: 0,
    abreEnDias: null,
    orden: "prob",
  });

  useEffect(() => {
    // localStorage no existe durante el build estático: se lee ya montado.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClave(localStorage.getItem(CLAVE));
    setF((a) => ({ ...a, miEquipo: localStorage.getItem(MI_EQUIPO) ?? "" }));
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30_000);
    cargarProyecciones().then(setProy, () => setSinProyecciones(true));
    return () => clearInterval(reloj);
  }, []);

  const cargar = useCallback(async (c: string) => {
    try {
      setDatos(await cargarLiga(c));
      setError(null);
    } catch (e) {
      if (e instanceof ClaveIncorrecta) {
        localStorage.removeItem(CLAVE);
        setClave(null);
        setDatos(null);
      }
      setError(e instanceof Error ? e.message : "Error desconocido");
    }
  }, []);

  useEffect(() => {
    if (!clave || !LIGA_API_URL) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar(clave);
    const id = setInterval(() => cargar(clave), REFRESCO_MS);
    return () => clearInterval(id);
  }, [clave, cargar]);

  const cambiar = (cambio: Partial<Filtros>) => {
    if (cambio.miEquipo !== undefined) localStorage.setItem(MI_EQUIPO, cambio.miEquipo);
    setLimite(POR_PAGINA);
    setF((a) => ({ ...a, ...cambio }));
  };

  const duenos = useMemo(() => new Map(datos?.equipos.map((e) => [e.id, e.nombre])), [datos]);
  const robos = useMemo(() => (datos ? buscarRobos(datos, proy, f, ahora) : []), [datos, proy, f, ahora]);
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

      {!LIGA_API_URL ? (
        <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-4 text-amber-200 text-sm">
          Falta conectar esta página con LaLiga Fantasy.
        </p>
      ) : !clave ? (
        <PedirClave
          error={error}
          onClave={(c) => {
            localStorage.setItem(CLAVE, c);
            setError(null);
            setClave(c);
          }}
        />
      ) : (
        <>
          {error && (
            <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-300 text-sm">
              No se pudieron leer los datos: {error}
            </p>
          )}
          {datos && ahora - Date.parse(datos.actualizadoEn) > DATOS_VIEJOS_MS && (
            <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-3 text-amber-200 text-sm">
              Estos datos llevan más de 2 horas sin actualizarse.{datos.aviso && ` ${datos.aviso}`}
            </p>
          )}
          {!datos && !error && <p className="text-neutral-500 text-sm">Cargando la liga…</p>}
        </>
      )}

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
                  <select className={CONTROL} value={f.miEquipo} onChange={(e) => cambiar({ miEquipo: e.target.value })}>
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
                <Campo titulo="Prob. de recuperar">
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
                    <option value="margen">Margen estimado</option>
                    <option value="sobrecoste">Cláusula vs. valor</option>
                    <option value="clausula">Cláusula más barata</option>
                  </select>
                </Campo>
              </div>
              <p className="text-xs text-neutral-500">
                Recuperar = que el valor llegue a lo que pagas de cláusula en algún momento de esos
                30 días. La probabilidad y la proyección son estimaciones propias según lo que hicieron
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
