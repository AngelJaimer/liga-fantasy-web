import { useEffect, useMemo, useState } from "react";
import Dato from "@/components/Dato";
import MiDinero from "@/components/MiDinero";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, BOTON_SUAVE, Cambio, Cargando, Explicacion, Importe, Jugador, REJILLA, Segmentos, TARJETA, ValorFuturo, motivoSinDato } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { corto, eur } from "@/lib/formato";
import { LIGA_API_URL, cargarMercado } from "@/lib/ligaViva";
import { evaluarMercado, textoRestante, type Oferta } from "@/lib/robos";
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

function TarjetaOferta({ o, ahora, titular }: { o: Oferta; ahora: number; titular: number | null | undefined }) {
  const [abierto, setAbierto] = useState(false);
  const j = o.jugador;
  return (
    <li className={`${TARJETA} space-y-4`}>
      <div className="flex items-start justify-between gap-3">
        <Jugador nombre={j.nombre} club={j.club} posicion={j.posicion} titular={titular}>
          {j.deManager && " · lo vende un mánager"}
        </Jugador>
        <div className="shrink-0 text-right">
          <div className={`font-cifra text-2xl font-semibold leading-none ${o.puja ? "" : "text-neutral-400"}`}>
            {o.puja === null ? "Sin dato" : o.puja === 0 ? "No rentable" : corto(o.puja)}
          </div>
          <div className="mt-1 text-xs text-neutral-400">{o.puja === null ? motivoSinDato(o.tendencia !== null) : o.puja ? "puja hasta" : "a 14 días"}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Dato titulo="Sale por"><Importe n={j.precio} /></Dato>
        <Dato titulo="Valor hoy">
          <Importe n={j.valor} />
          <span className="block"><Cambio n={o.cambioDiario} /></span>
        </Dato>
        <Dato titulo="En 14 días"><ValorFuturo p={o.proyeccion} /></Dato>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-3 text-sm text-neutral-300">
        <span>{j.cierra && `Cierra en ${textoRestante(Date.parse(j.cierra) - ahora)}`}</span>
        <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)} className={BOTON_SUAVE}>
          {abierto ? "Cerrar" : "Detalle"}
        </button>
      </div>
      {abierto && (
        <HistoricoValor t={o.tendencia}>
          <Dato titulo="Precio exacto">{eur(j.precio)}</Dato>
          {o.puja ? <Dato titulo="Puja rentable exacta">{eur(o.puja)}</Dato> : null}
        </HistoricoValor>
      )}
    </li>
  );
}

/** Los que están a la venta. Se ven sin clave. */
export default function EnVenta({ alLeer, titular }: { alLeer: (actualizadoEn: string) => void; titular: (id: string) => number | null | undefined }) {
  const { clave, ligaId, proy, ahora, vuelta, datos } = useLiga();
  // Con el id de su liga: al cambiar arriba, lo de la anterior deja de valer.
  const [leido, setLeido] = useState<{ ligaId: string; mercado?: MercadoPublico; error?: string } | null>(null);
  const [vendedor, setVendedor] = useState<Vendedor>("laliga");
  const { mercado = null, error = null } = leido?.ligaId === ligaId ? leido! : {};

  useEffect(() => {
    if (!LIGA_API_URL || ligaId === null) return;
    let vigente = true;
    const cargar = () =>
      cargarMercado(clave, ligaId).then(
        (m) => {
          if (!vigente) return;
          setLeido({ ligaId, mercado: m });
          alLeer(m.actualizadoEn);
        },
        (e) =>
          vigente &&
          setLeido((a) => ({
            ...(a?.ligaId === ligaId ? a : { ligaId }),
            error: e instanceof Error ? e.message : "Error desconocido",
          }))
      );
    cargar();
    const refresco = setInterval(cargar, REFRESCO_MS);
    return () => {
      vigente = false;
      clearInterval(refresco);
    };
  }, [clave, ligaId, vuelta, alLeer]);

  const ofertas = useMemo(
    () => (mercado ? evaluarMercado(mercado.jugadores, proy, ahora) : []),
    [mercado, proy, ahora]
  );
  const visibles = ofertas.filter((o) => vendidoPor(o, vendedor));

  return (
    <div className="space-y-5">
      {!LIGA_API_URL && <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>}
      {error && <Aviso tono="error">No se pudo leer el mercado: {error}</Aviso>}
      <MiDinero datos={datos} />
      {LIGA_API_URL && !mercado && !error && <Cargando que="el mercado" />}
      {mercado && ofertas.length === 0 && (
        <p className="text-sm text-neutral-400">
          No hay jugadores en el mercado ahora mismo. Si acaba de cambiar, los nuevos tardan hasta media hora en
          aparecer.
        </p>
      )}
      {ofertas.length > 0 && (
        <>
          <div className="space-y-2 sm:flex sm:items-start sm:justify-between sm:gap-4 sm:space-y-0">
            <Segmentos
              etiqueta="Quién vende"
              opciones={VENDEDORES.map(([id, nombre]) => [id, nombre, ofertas.filter((o) => vendidoPor(o, id)).length] as const)}
              valor={vendedor}
              onCambio={setVendedor}
            />
            <Explicacion titulo="Qué es la puja rentable">
              <p>
                Lo máximo que podrías pagar con un 50% de probabilidad estimada de que el valor llegue a esa cifra en
                14 días. Es una estimación propia, sin contar lesiones ni partidos.
              </p>
              <p>
                Con los que valen menos de 1 M€ y con los entrenadores acierta menos. Sale «sin dato» si acaba de entrar en
                el juego y aún no tiene histórico.
              </p>
            </Explicacion>
          </div>
          {visibles.length === 0 && (
            <p className="text-sm text-neutral-400">
              {vendedor === "laliga" ? "LaLiga no vende a nadie ahora mismo." : "Ningún mánager vende a nadie ahora mismo."}
            </p>
          )}
          <ul className={REJILLA}>
            {visibles.map((o) => (
              <TarjetaOferta key={o.jugador.id} o={o} ahora={ahora} titular={titular(o.jugador.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
