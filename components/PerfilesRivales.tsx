"use client";

import { useEffect, useMemo, useState } from "react";
import Dato from "@/components/Dato";
import { esRapido } from "@/lib/blindajes";
import type { Partidos } from "@/lib/inteligencia";
import { Aviso, Barra, Cargando, Desplegable, Etiqueta, FILAS, Cambio, Importe, Info, type Tono } from "@/components/Ui";
import { colorCambio, corto, pct } from "@/lib/formato";
import { cargarOperaciones, cargarValores, type DatosVivos } from "@/lib/ligaViva";
import { crearPerfiles, type FichajeDetallado, type Nivel, type Perfil } from "@/lib/perfiles";
import type { Operaciones, SaldoRival, ValoresDiarios } from "@/worker/src/saldos";

const TONO: Record<Nivel, [Tono, string]> = {
  Peligroso: ["mal", "bg-red-400"],
  "A vigilar": ["cuidado", "bg-amber-300"],
  "No peligroso": ["bien", "bg-emerald-400"],
};

const lectura = (n: number) =>
  n >= 90 ? "Sabe elegir" : n >= 70 ? "Parece que sabe elegir" : n > 30 ? "Ni mejor ni peor que al azar" : "Elige peor que al azar";

const fecha = (ms: number) => new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/** Lo que lo define, en un vistazo; y lo que implica, al abrirlo. */
function claves(p: Perfil, saldo: SaldoRival | undefined): [string, string][] {
  const h = saldo?.habitos;
  const subidas = h && h.desbloqueados >= 4 ? h.subidos / h.desbloqueados : null;
  const lista: ([string, string] | false)[] = [
    esRapido(p.rapidez ?? undefined) &&
      ["Roba al instante", `${p.rapidez!.enHora} de sus ${p.rapidez!.robos} robos fueron en la primera hora, y ${p.rapidez!.en5min} en los 5 primeros minutos: ten el blindaje preparado.`],
    p.aMi > 0 && [`Te quitó ${p.aMi}`, `Te ha fichado ${p.aMi} ${p.aMi === 1 ? "jugador" : "jugadores"} esta temporada.`],
    subidas !== null && subidas >= 0.7 && ["Sube cláusulas", "Si quieres a uno suyo, no esperes a que siga abierto: suele subirlas."],
    subidas !== null && subidas <= 0.3 && ["No sube cláusulas", "Vigila sus desbloqueos en Mercado, «Cuenta atrás»."],
    p.diasMediana !== null && p.diasMediana < 7 && ["Compra y vende rápido", "La mitad de sus fichajes le duran menos de una semana."],
  ];
  return lista.filter((t): t is [string, string] => !!t);
}

function Fila({ f, nombres }: { f: FichajeDetallado; nombres: Map<string, string> }) {
  return (
    <li className="py-2">
      <div className="flex justify-between gap-3">
        <span>{f.nombre}</span>
        <span className={`tabular-nums ${colorCambio(f.resultado)}`}>
          {f.resultado === null ? "—" : `${corto(f.resultado)} (${pct(f.resultado / f.precio)})`}
        </span>
      </div>
      <div className="flex justify-between gap-3 text-sm text-neutral-400">
        <span>
          {fecha(f.en)} · <Importe n={f.precio} /> · {f.de ? `de ${nombres.get(f.de) ?? "otro mánager"}` : "de LaLiga"}
          {f.salida ? ` · vendido el ${fecha(f.salida.en)}` : " · lo tiene"}
        </span>
        <span className="shrink-0">{f.puntos} pts</span>
      </div>
    </li>
  );
}

function Rival({ p, saldo, nombres }: { p: Perfil; saldo?: SaldoRival; nombres: Map<string, string> }) {
  const buenos = p.ultimos.filter((f) => (f.resultado ?? 0) > 0).length;
  const rasgos = claves(p, saldo);
  const [tono, barra] = TONO[p.nivel];
  return (
    <li>
      <Desplegable
        resumen={
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-medium">{nombres.get(p.equipoId) ?? "—"}</span>
              <span className="flex shrink-0 items-center gap-2">
                <Etiqueta tono={tono}>{p.nivel}</Etiqueta>
                <span className="w-7 text-right font-cifra text-xl font-semibold leading-none tabular-nums">{p.peligro}</span>
              </span>
            </div>
            <Barra n={p.peligro / 100} className={barra} />
            {rasgos.length > 0 && <div className="flex flex-wrap gap-1">{rasgos.slice(0, 3).map(([t]) => <Etiqueta key={t}>{t}</Etiqueta>)}</div>}
          </div>
        }
      >
        <div className="grid grid-cols-3 gap-3">
          <Dato titulo="Ha ganado"><span className={colorCambio(p.total.resultado)}>{corto(p.total.resultado)}</span></Dato>
          <Dato titulo="Aciertos">{p.total.enPositivo} de {p.total.conResultado}</Dato>
          <Dato titulo="Puntos (5 j.)">{p.forma === null ? "—" : p.forma.toLocaleString("es-ES", { maximumFractionDigits: 1 })}</Dato>
          <Dato titulo="Robos (30 d)">{p.aManagersMes}</Dato>
          <Dato titulo="Tarda en robar">
            {!p.rapidez ? "—" : p.rapidez.mediana < 48 ? `${Math.round(p.rapidez.mediana)} h` : `${Math.round(p.rapidez.mediana / 24)} días`}
          </Dato>
          <Dato titulo="Aguanta">{p.diasMediana === null ? "—" : `${Math.round(p.diasMediana)} días`}</Dato>
        </div>
        {p.estrategia !== null && p.ventaja !== null && (
          <div className="space-y-1.5 text-sm">
            <p className="flex justify-between gap-3">
              <span>{lectura(p.estrategia)}</span>
              <span className="text-neutral-400"><Cambio n={p.ventaja} /> en 7 días</span>
            </p>
            {/* La marca del centro es fichar al azar. */}
            <div aria-hidden className="relative">
              <Barra n={p.estrategia / 100} />
              <div className="absolute -top-1 left-1/2 h-3.5 w-0.5 bg-neutral-500" />
            </div>
            <p className="flex justify-between text-xs text-neutral-400"><span>Suerte</span><span>Estrategia</span></p>
          </div>
        )}
        {(rasgos.length > 0 || p.pujaAlta !== null) && (
          <ul className="list-outside list-disc space-y-1 pl-4 text-sm text-neutral-300 marker:text-neutral-500">
            {p.pujaAlta !== null && <li>Para ganarle una puja, ofrece más de un {pct(Math.max(0, p.pujaAlta), 1).replace("+", "")} sobre el valor.</li>}
            {rasgos.map(([t, texto]) => <li key={t}>{texto}</li>)}
          </ul>
        )}
        <details className="text-sm">
          <summary className="py-2 text-neutral-300">Últimos {p.ultimos.length} fichajes · {buenos} en positivo</summary>
          <ul className="divide-y divide-neutral-800">
            {p.ultimos.map((f) => <Fila key={`${f.jugador}-${f.en}`} f={f} nombres={nombres} />)}
          </ul>
        </details>
        <details className="text-sm text-neutral-400">
          <summary className="py-2">Por qué esta nota</summary>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 tabular-nums">
            {p.notas.map((n) => (
              <div key={n.titulo} className="contents">
                <dt>{n.titulo}</dt>
                <dd className="text-right">{n.nota === null ? "sin datos" : `${n.nota}/100`}</dd>
              </div>
            ))}
          </dl>
        </details>
      </Desplegable>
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
      ([operaciones, valores]) => {
        setCargado({ operaciones, valores });
        setError(null);
      },
      (e) => setError(e instanceof Error ? e.message : "Error desconocido")
    );
  }, [clave, ligaId, datos.actualizadoEn]);

  // Los perfiles cambian poco: se recalculan con datos nuevos, no con cada tic del reloj.
  const hora = Math.floor(ahora / 3_600_000) * 3_600_000;
  const perfiles = useMemo(
    () =>
      cargado?.operaciones.completo && partidos?.historial && miEquipo
        ? crearPerfiles({
            ...cargado, equipos: datos.equipos, jugadores: datos.jugadores, saldos: datos.saldos?.equipos ?? [], rapidez: datos.rapidez,
            miEquipo, historial: partidos.historial, inicios: partidos.inicios ?? {}, ahora: hora + 3_600_000,
          })
        : null,
    [cargado, partidos, datos, miEquipo, hora]
  );
  const nombres = new Map(datos.equipos.map((e) => [e.id, e.nombre]));

  if (error) return <Aviso>No se pudieron cargar los fichajes de la liga: {error}</Aviso>;
  if (!miEquipo) return null;
  if (cargado && !cargado.operaciones.completo) {
    return <p className="text-sm text-neutral-400">El historial de la liga aún se está descargando.</p>;
  }
  if (cargado && partidos && !partidos.historial) {
    return <p className="text-sm text-neutral-400">Faltan los puntos de cada jugador: llegarán con la próxima publicación.</p>;
  }
  if (!perfiles) return <Cargando que="los perfiles" />;
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="font-cifra text-xl font-semibold">De más a menos peligro</h2>
        <Info titulo="Cómo se mide el peligro">
          <p>Compara a tus rivales entre sí:</p>
          <ul className="space-y-1">
            <li><b>25 %</b> puntos recientes</li>
            <li><b>25 %</b> acierto al fichar</li>
            <li><b>20 %</b> robos a otros mánagers</li>
            <li><b>15 %</b> clasificación</li>
            <li><b>15 %</b> dinero estimado</li>
          </ul>
          <p>
            <b>Suerte o estrategia:</b> cuánto suben sus fichajes en 7 días frente a jugadores de valor parecido. En el centro, como
            elegir al azar.
          </p>
          <p>
            Lo ganado es la venta, o el valor de hoy, menos el precio. No incluye lo que subió la cláusula a jugadores que ya vendió.
          </p>
        </Info>
      </div>
      <ul className={FILAS}>
        {perfiles.map((p) => (
          <Rival key={p.equipoId} p={p} saldo={datos.saldos?.equipos.find((s) => s.equipoId === p.equipoId)} nombres={nombres} />
        ))}
      </ul>
    </section>
  );
}
