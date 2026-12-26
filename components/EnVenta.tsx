import { useEffect, useMemo, useState, type ReactNode } from "react";
import Dato from "@/components/Dato";
import FichaJugador from "@/components/FichaJugador";
import MiDinero from "@/components/MiDinero";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, Cargando, Importe, Info, REJILLA, Segmentos, motivoSinDato } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { corto, eur } from "@/lib/formato";
import { LIGA_API_URL, cargarMercado } from "@/lib/ligaViva";
import type { Rendimiento } from "@/lib/rendimiento";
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

function TarjetaOferta({ o, ahora, rendimiento }: { o: Oferta; ahora: number; rendimiento: Rendimiento | null }) {
  const j = o.jugador;
  return (
    <FichaJugador
      jugador={j}
      duenoTexto={j.deManager && "de un mánager"}
      rendimiento={rendimiento}
      cifra={
        o.puja === null
          ? { valor: "Sin dato", pie: motivoSinDato(o.tendencia !== null), color: "text-neutral-400" }
          : o.puja === 0
            ? { valor: "No rentable", pie: "a 14 días", color: "text-neutral-400" }
            : { valor: corto(o.puja), pie: "puja hasta" }
      }
      primero={
        <Dato titulo="Sale por">
          <Importe n={j.precio} />
          {j.cierra && <span className="block whitespace-nowrap text-xs leading-5 text-neutral-400">quedan {textoRestante(Date.parse(j.cierra) - ahora)}</span>}
        </Dato>
      }
      valor={{ hoy: j.valor, cambio: o.cambioDiario, tendencia: o.tendencia }}
      tercero={<Dato titulo="En 14 días"><Importe n={o.proyeccion?.[14] ?? null} /></Dato>}
      detalle={() => (
        <HistoricoValor t={o.tendencia} proyeccion={o.proyeccion}>
          <Dato titulo="Precio exacto">{eur(j.precio)}</Dato>
          {o.puja ? <Dato titulo="Puja rentable exacta">{eur(o.puja)}</Dato> : null}
        </HistoricoValor>
      )}
    />
  );
}

/** Los que están a la venta. Se ven sin clave. */
export default function EnVenta({ rendimiento, leyenda }: { rendimiento: (id: string) => Rendimiento | null; leyenda: ReactNode }) {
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
  }, [clave, ligaId, vuelta]);

  const ofertas = useMemo(
    () => (mercado ? evaluarMercado(mercado.jugadores, proy, ahora) : []),
    [mercado, proy, ahora]
  );
  const visibles = ofertas.filter((o) => vendidoPor(o, vendedor));

  return (
    <div className="space-y-4">
      {!LIGA_API_URL && <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>}
      {error && <Aviso tono="error">No se pudo leer el mercado: {error}</Aviso>}
      <MiDinero datos={datos} />
      {LIGA_API_URL && !mercado && !error && <Cargando que="el mercado" />}
      {mercado && ofertas.length === 0 && (
        <p className="text-sm text-neutral-400">
          El mercado está vacío. Si acaba de cambiar, los nuevos tardan hasta media hora en salir.
        </p>
      )}
      {ofertas.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2">
            <Segmentos
              etiqueta="Quién vende"
              opciones={VENDEDORES.map(([id, nombre]) => [id, nombre, ofertas.filter((o) => vendidoPor(o, id)).length] as const)}
              valor={vendedor}
              onCambio={setVendedor}
            />
            <Info titulo="Hasta cuánto pujar">
              <p>
                «Puja hasta» es lo que recuperarías vendiéndolo a LaLiga dentro de 14 días, con una venta normal: un 5 % sobre su
                valor. Si pagas más, lo normal es perder dinero. Es una estimación propia, que no sabe de lesiones.
              </p>
              <p>Por debajo de 1 M€ y con entrenadores acierta menos.</p>
              {leyenda}
            </Info>
          </div>
          {visibles.length === 0 && (
            <p className="text-sm text-neutral-400">
              {vendedor === "laliga" ? "LaLiga no vende a nadie ahora." : "Ningún mánager vende a nadie ahora."}
            </p>
          )}
          <ul className={REJILLA}>
            {visibles.map((o) => (
              <TarjetaOferta key={o.jugador.id} o={o} ahora={ahora} rendimiento={rendimiento(o.jugador.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
