"use client";

import { useEffect, useMemo, useState } from "react";
import Dato from "@/components/Dato";
import type { Partidos } from "@/lib/inteligencia";
import { colorCambio, eur, pct } from "@/lib/formato";
import { cargarOperaciones, cargarValores, type DatosVivos } from "@/lib/ligaViva";
import { crearPerfiles, type FichajeDetallado, type Nivel, type Perfil } from "@/lib/perfiles";
import type { Operaciones, SaldoRival, ValoresDiarios } from "@/worker/src/saldos";

const COLOR: Record<Nivel, string> = {
  Peligroso: "bg-red-950 text-red-300 border-red-800",
  "A vigilar": "bg-amber-950 text-amber-300 border-amber-800",
  "No peligroso": "bg-emerald-950 text-emerald-300 border-emerald-800",
};

const lectura = (n: number) =>
  n >= 90 ? "difícilmente es suerte" : n >= 70 ? "parece estrategia" : n > 30 ? "no se distingue de la suerte" : n > 10 ? "elige algo peor que al azar" : "elige peor que al azar";

const fecha = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

function claves(p: Perfil, saldo: SaldoRival | undefined): string[] {
  const h = saldo?.habitos;
  const subidas = h && h.conMotivo >= 4 ? h.subidos / h.conMotivo : null;
  return [
    p.aMi > 0 && `Te ha fichado ${p.aMi} ${p.aMi === 1 ? "jugador" : "jugadores"} esta temporada.`,
    p.pujaAlta !== null &&
      `Para ganarle una puja, ofrece más de un ${pct(Math.max(0, p.pujaAlta), 1).replace("+", "")} sobre el valor: cubre 8 de cada 10 de las que ganó en 60 días.`,
    subidas !== null && subidas >= 0.7 && "Suele subir las cláusulas: si quieres a uno suyo, no esperes a que siga abierto.",
    subidas !== null && subidas <= 0.3 && "Sube pocas cláusulas: vigila sus desbloqueos en «Cuenta atrás».",
    p.diasMediana !== null && p.diasMediana < 7 && "Compra y vende rápido: la mitad de sus fichajes le duran menos de una semana.",
  ].filter((t): t is string => !!t);
}

function Fila({ f, nombres }: { f: FichajeDetallado; nombres: Map<string, string> }) {
  return (
    <li className="py-2">
      <div className="flex justify-between gap-3">
        <span>{f.nombre}</span>
        <span className={`tabular-nums ${colorCambio(f.resultado)}`}>
          {f.resultado === null ? "—" : `${eur(f.resultado)} (${pct(f.resultado / f.precio)})`}
        </span>
      </div>
      <div className="flex justify-between gap-3 text-xs text-neutral-500">
        <span>
          {fecha(f.en)} · {eur(f.precio)} · {f.de ? `de ${nombres.get(f.de) ?? "otro mánager"}` : "de LaLiga"}
          {f.salida ? ` · vendido el ${fecha(f.salida.en)}` : " · lo tiene"}
        </span>
        <span className="shrink-0">{f.puntos} pts</span>
      </div>
    </li>
  );
}

function Tarjeta({ p, saldo, nombres }: { p: Perfil; saldo?: SaldoRival; nombres: Map<string, string> }) {
  const buenos = p.ultimos.filter((f) => (f.resultado ?? 0) > 0).length;
  return (
    <li className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-900/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{nombres.get(p.equipoId) ?? "—"}</h2>
        <span className={`rounded-md border px-2 py-1 text-sm font-semibold ${COLOR[p.nivel]}`}>
          {p.nivel} · {p.peligro}/100
        </span>
      </div>
      <p className="text-sm text-neutral-300">
        {p.estrategia === null || p.ventaja === null ? (
          "Pocos fichajes para saber si acierta por suerte o por estrategia."
        ) : (
          <>
            <span className="font-semibold">Suerte o estrategia: {p.estrategia}/100</span>, {lectura(p.estrategia)}. En 7
            días, sus fichajes rinden un {pct(p.ventaja, 1)} frente a jugadores de valor parecido.
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <Dato titulo="Fichajes en positivo">
          {p.total.enPositivo} de {p.total.conResultado}
        </Dato>
        <Dato titulo="Resultado de la temporada">
          <span className={colorCambio(p.total.resultado)}>{eur(p.total.resultado)}</span>
        </Dato>
        <Dato titulo="Puntos por jornada (5 últ.)">
          {p.forma === null ? "—" : p.forma.toLocaleString("es-ES", { maximumFractionDigits: 1 })}
        </Dato>
        <Dato titulo="Fichados a mánagers (30 d)">{p.aManagersMes}</Dato>
        <Dato titulo="Aguanta un fichaje">{p.diasMediana === null ? "—" : `${Math.round(p.diasMediana)} días`}</Dato>
      </div>
      <ul className="list-outside list-disc space-y-0.5 pl-4 text-sm text-neutral-300">
        {claves(p, saldo).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-neutral-300">
          Últimos {p.ultimos.length} fichajes: {buenos} en positivo
        </summary>
        <ul className="divide-y divide-neutral-800">
          {p.ultimos.map((f) => (
            <Fila key={`${f.jugador}-${f.en}`} f={f} nombres={nombres} />
          ))}
        </ul>
      </details>
      <details className="text-sm text-neutral-400">
        <summary className="cursor-pointer py-1">Por qué esta nota</summary>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
          {p.notas.map((n) => (
            <div key={n.titulo} className="contents">
              <dt>{n.titulo}</dt>
              <dd className="text-right">{n.nota === null ? "sin datos" : `${n.nota}/100`}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

export default function PerfilesRivales({
  datos, clave, ligaId, partidos, miEquipo, ahora,
}: {
  datos: DatosVivos; clave: string; ligaId: string; partidos: Partidos | null; miEquipo: string; ahora: number;
}) {
  const [cargado, setCargado] = useState<{ operaciones: Operaciones; valores: ValoresDiarios } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([cargarOperaciones(clave, ligaId), cargarValores()]).then(
      ([operaciones, valores]) => setCargado({ operaciones, valores }),
      (e) => setError(e instanceof Error ? e.message : "Error desconocido")
    );
  }, [clave, ligaId]);

  // Los perfiles cambian poco: se recalculan con datos nuevos, no con cada tic del reloj.
  const hora = Math.floor(ahora / 3_600_000) * 3_600_000;
  const perfiles = useMemo(
    () =>
      cargado?.operaciones.completo && partidos?.historial && miEquipo
        ? crearPerfiles({
            ...cargado, equipos: datos.equipos, jugadores: datos.jugadores, saldos: datos.saldos?.equipos ?? [],
            miEquipo, historial: partidos.historial, inicios: partidos.inicios ?? {}, ahora: hora + 3_600_000,
          })
        : null,
    [cargado, partidos, datos, miEquipo, hora]
  );
  const nombres = new Map(datos.equipos.map((e) => [e.id, e.nombre]));

  if (error) return <p className="text-sm text-amber-300">No se pudieron cargar los fichajes de la liga: {error}</p>;
  if (!miEquipo) return <p className="text-sm text-amber-300">Elige tu equipo para ver a tus rivales.</p>;
  if (cargado && !cargado.operaciones.completo) {
    return <p className="text-sm text-neutral-400">El historial de la liga aún se está descargando.</p>;
  }
  if (cargado && partidos && !partidos.historial) {
    return <p className="text-sm text-neutral-400">Faltan los puntos de cada jugador: llegarán con la próxima publicación.</p>;
  }
  if (!perfiles) return <p className="text-sm text-neutral-400">Calculando perfiles…</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-neutral-500">
        El peligro compara a tus rivales entre sí: forma (25 %), acierto al fichar (25 %), fichajes a otros mánagers (20 %),
        clasificación (15 %) y dinero estimado (15 %). El resultado de cada fichaje es la venta, o su valor de hoy, menos el
        precio; no incluye subidas de cláusula de jugadores que ya vendió. Los puntos son los que hizo mientras era suyo, lo
        alineara o no.
      </p>
      <ul className="space-y-3">
        {perfiles.map((p) => (
          <Tarjeta key={p.equipoId} p={p} saldo={datos.saldos?.equipos.find((s) => s.equipoId === p.equipoId)} nombres={nombres} />
        ))}
      </ul>
    </div>
  );
}
