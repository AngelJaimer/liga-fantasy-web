"use client";

import { useEffect, useMemo, useState } from "react";
import Dato from "@/components/Dato";
import DatoProyeccion from "@/components/DatoProyeccion";
import HistoricoValor from "@/components/HistoricoValor";
import { colorCambio, eur, fechaHora, pct } from "@/lib/formato";
import { LIGA_API_URL, cargarMercado, cargarProyecciones } from "@/lib/ligaViva";
import { useLigaElegida } from "@/lib/useLigaElegida";
import SelectorLiga from "@/components/SelectorLiga";
import { evaluarMercado, textoRestante, type Oferta, type Proyecciones } from "@/lib/robos";
import type { MercadoPublico } from "@/worker/src/laliga";

const REFRESCO_MS = 5 * 60_000;

type Vendedor = "laliga" | "managers" | "todos";
const VENDEDORES: [Vendedor, string][] = [
  ["laliga", "LaLiga"],
  ["managers", "Mánagers"],
  ["todos", "Todos"],
];
const vendidoPor = (o: Oferta, v: Vendedor) =>
  v === "todos" || o.jugador.deManager === (v === "managers");

function TarjetaOferta({ o, ahora }: { o: Oferta; ahora: number }) {
  const [abierto, setAbierto] = useState(false);
  const j = o.jugador;
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium truncate">{j.nombre}</div>
          <div className="text-xs text-neutral-500">
            {j.club ?? "—"} · {j.posicion ?? "—"}
            {j.deManager && " · lo vende un mánager"}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] uppercase text-neutral-500">Puja rentable (est.)</div>
          <div className={o.puja === 0 ? "text-sm text-red-400" : "font-semibold"}>
            {o.puja === null ? "Sin dato" : o.puja === 0 ? "Sin rentabilidad" : eur(o.puja)}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
        <Dato titulo="Precio de salida">{eur(j.precio)}</Dato>
        <Dato titulo="Valor hoy">
          {eur(j.valor)}{" "}
          <span className={`text-xs ${colorCambio(o.cambioDiario)}`}>{pct(o.cambioDiario, 1)}</span>
        </Dato>
        <DatoProyeccion p={o.proyeccion} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-neutral-400">
          {j.cierra && `Cierra en ${textoRestante(Date.parse(j.cierra) - ahora)}`}
        </span>
        <button
          type="button"
          aria-expanded={abierto}
          onClick={() => setAbierto(!abierto)}
          className="rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-200 shrink-0"
        >
          {abierto ? "Cerrar" : "Detalle"}
        </button>
      </div>
      {abierto && <HistoricoValor t={o.tendencia} />}
    </div>
  );
}

export default function MercadoPage() {
  const { clave, ligaId, ligas, elegirLiga } = useLigaElegida();
  const [mercado, setMercado] = useState<MercadoPublico | null>(null);
  const [proy, setProy] = useState<Proyecciones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(0);
  const [vendedor, setVendedor] = useState<Vendedor>("laliga");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30_000);
    // Sin proyecciones el mercado sigue siendo útil: solo faltan las estimaciones.
    cargarProyecciones().then(setProy, () => {});
    return () => clearInterval(reloj);
  }, []);

  useEffect(() => {
    if (!LIGA_API_URL || ligaId === null) return;
    // Al cambiar de liga, lo que llegue tarde de la anterior no vale.
    let vigente = true;
    const cargar = () =>
      cargarMercado(clave, ligaId).then(
        (m) => {
          if (!vigente) return;
          setMercado(m);
          setError(null);
        },
        (e) => vigente && setError(e instanceof Error ? e.message : "Error desconocido")
      );
    cargar();
    const refresco = setInterval(cargar, REFRESCO_MS);
    return () => {
      vigente = false;
      clearInterval(refresco);
    };
  }, [clave, ligaId]);

  const ofertas = useMemo(
    () => (mercado ? evaluarMercado(mercado.jugadores, proy, ahora) : []),
    [mercado, proy, ahora]
  );
  const visibles = ofertas.filter((o) => vendidoPor(o, vendedor));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Mercado</h1>
        <p className="text-neutral-400 text-sm mt-1">
          {mercado
            ? `El mercado real de la liga, leído el ${fechaHora(Date.parse(mercado.actualizadoEn))}.`
            : "El mercado real de la liga."}
        </p>
        <p className="text-neutral-500 text-xs mt-2">
          Puja rentable: lo máximo que podrías pagar con un 50% de probabilidad estimada de que el
          valor llegue a esa cifra en 14 días. Es una estimación propia, sin contar lesiones ni
          partidos.
        </p>
      </div>

      <SelectorLiga
        ligas={ligas}
        ligaId={ligaId}
        onElegir={(id) => {
          setMercado(null);
          setError(null);
          elegirLiga(id);
        }}
      />
      {!LIGA_API_URL && (
        <p className="rounded-lg border border-amber-900 bg-amber-950/30 p-4 text-amber-200 text-sm">
          Falta conectar esta página con LaLiga Fantasy.
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-300 text-sm">
          No se pudo leer el mercado: {error}
        </p>
      )}
      {LIGA_API_URL && !mercado && !error && (
        <p className="text-sm text-neutral-500">Cargando el mercado…</p>
      )}
      {mercado && ofertas.length === 0 && (
        <p className="text-sm text-neutral-500">
          No hay jugadores en el mercado ahora mismo. Si acaba de cambiar, los nuevos tardan hasta
          media hora en aparecer.
        </p>
      )}
      {ofertas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Quién vende">
          <span className="text-sm text-neutral-400 mr-1">Vende:</span>
          {VENDEDORES.map(([id, nombre]) => (
            <button
              key={id}
              type="button"
              aria-pressed={vendedor === id}
              onClick={() => setVendedor(id)}
              className={`rounded-md px-3 py-2 text-sm ${
                vendedor === id ? "bg-emerald-600 text-white font-semibold" : "bg-neutral-900 text-neutral-300"
              }`}
            >
              {nombre} ({ofertas.filter((o) => vendidoPor(o, id)).length})
            </button>
          ))}
        </div>
      )}
      {ofertas.length > 0 && visibles.length === 0 && (
        <p className="text-sm text-neutral-500">
          {vendedor === "laliga"
            ? "LaLiga no vende a nadie ahora mismo."
            : "Ningún mánager vende a nadie ahora mismo."}
        </p>
      )}
      <div className="space-y-3">
        {visibles.map((o) => (
          <TarjetaOferta key={o.jugador.id} o={o} ahora={ahora} />
        ))}
      </div>
    </div>
  );
}
