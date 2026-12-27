import { useEffect, useMemo, useState, type ReactNode } from "react";
import Dato from "@/components/Dato";
import FichaJugador from "@/components/FichaJugador";
import MiDinero from "@/components/MiDinero";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, Cargando, Importe, Info, REJILLA, Segmentos, Selector, motivoSinDato } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { corto, diaMes, eur, fechaHora } from "@/lib/formato";
import type { Partidos } from "@/lib/inteligencia";
import { LIGA_API_URL, cargarMercado } from "@/lib/ligaViva";
import { proximoPartido, type Rendimiento } from "@/lib/rendimiento";
import { evaluarMercado, textoRestante, type Oferta, type Plazo } from "@/lib/robos";
import { useGuardado } from "@/lib/useGuardado";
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

const PLAZOS = [["partido", "Próx. partido"], ["7", "7 días"], ["14", "14 días"]] as const;
const IDS_PLAZO = PLAZOS.map(([id]) => id);
/** Cuánto fiarse de cada uno: un mal partido suele torcer a los que venían subiendo. */
const PISTAS: Record<Plazo, string> = {
  partido: "Lo más seguro: venderlo antes de que juegue.",
  "7": "Orientativo: un mal partido puede hacer que baje.",
  "14": "Si todo va bien: puede jugar uno o dos partidos.",
};

/** La cifra grande de la ficha. */
function cifraDe(o: Oferta, plazo: Plazo) {
  if (o.puja) return { valor: corto(o.puja), pie: "puja hasta" };
  const [valor, pie] =
    o.puja === null ? ["Sin dato", o.proyeccion ? "sin fecha de partido" : motivoSinDato(o.tendencia !== null)]
    : !o.venta ? ["Sin tiempo", "juega antes de venderlo"]
    : ["No rentable", plazo === "partido" ? "hasta su partido" : `a ${plazo} días`];
  return { valor, pie, color: "text-neutral-400" };
}

function TarjetaOferta({ o, plazo, ahora, rendimiento }: { o: Oferta; plazo: Plazo; ahora: number; rendimiento: Rendimiento | null }) {
  const j = o.jugador;
  const cuando = plazo === "partido" ? o.venta && `el ${diaMes(o.venta.en)}` : `en ${plazo} días`;
  return (
    <FichaJugador
      jugador={j}
      duenoTexto={j.deManager && "de un mánager"}
      rendimiento={rendimiento}
      cifra={cifraDe(o, plazo)}
      primero={
        <Dato titulo="Sale por">
          <Importe n={j.precio} />
          {j.cierra && <span className="block whitespace-nowrap text-xs leading-5 text-neutral-400">quedan {textoRestante(Date.parse(j.cierra) - ahora)}</span>}
        </Dato>
      }
      valor={{ hoy: j.valor, cambio: o.cambioDiario, tendencia: o.tendencia }}
      tercero={<Dato titulo={cuando ? cuando[0].toUpperCase() + cuando.slice(1) : "Al venderlo"}><Importe n={o.venta?.valor ?? null} /></Dato>}
      detalle={() => (
        <HistoricoValor t={o.tendencia} proyeccion={o.proyeccion}>
          <Dato titulo="Precio exacto">{eur(j.precio)}</Dato>
          {o.puja ? <Dato titulo={`Puja rentable ${plazo === "partido" ? `al ${diaMes(o.venta!.en)}` : `a ${plazo}d`}`}>{eur(o.puja)}</Dato> : null}
          {plazo === "partido" && o.venta && <Dato titulo="Última oferta a tiempo">{fechaHora(o.venta.en)}</Dato>}
        </HistoricoValor>
      )}
    />
  );
}

/** Los que están a la venta. Se ven sin clave. */
export default function EnVenta({ partidos, rendimiento, leyenda }: { partidos: Partidos | null; rendimiento: (id: string) => Rendimiento | null; leyenda: ReactNode }) {
  const { clave, ligaId, proy, ahora, vuelta, datos } = useLiga();
  // Con el id de su liga: al cambiar arriba, lo de la anterior deja de valer.
  const [leido, setLeido] = useState<{ ligaId: string; mercado?: MercadoPublico; error?: string } | null>(null);
  const [vendedor, setVendedor] = useState<Vendedor>("laliga");
  const [plazo, setPlazo] = useGuardado<Plazo>("liga-fantasy-plazo-puja", IDS_PLAZO, "partido");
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

  // En negativo hay que vender antes de que empiece la jornada, aunque él juegue más tarde.
  const empieza = datos?.semana?.empieza ? Date.parse(datos.semana.empieza) : 0;
  const antesDeLaJornada = (datos?.miEquipo?.disponible ?? datos?.miEquipo?.saldo ?? 0) < 0 && empieza > ahora ? empieza : null;
  const ofertas = useMemo(() => {
    if (!mercado) return [];
    const venderAntesDe = (id: string) => {
      const juega = proximoPartido(id, partidos, ahora)?.fecha ?? null;
      return juega === null ? null : Math.min(juega, antesDeLaJornada ?? Infinity);
    };
    return evaluarMercado(mercado.jugadores, proy, ahora, plazo, venderAntesDe);
  }, [mercado, proy, ahora, plazo, partidos, antesDeLaJornada]);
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
                «Puja hasta» es lo que recuperarías vendiéndolo a LaLiga dentro del plazo que elijas. Si pagas más, lo normal es
                perder dinero. Es una estimación propia, que no sabe de lesiones.
              </p>
              <ul className="space-y-1">
                <li><strong>Próx. partido:</strong> con la última oferta antes de que juegue o, si estás en negativo, antes de la jornada. Es lo más seguro.</li>
                <li><strong>7 días:</strong> orientativo, porque puede jugar entre medias.</li>
                <li><strong>14 días:</strong> si todo va bien o no hay partidos.</li>
              </ul>
              <p>
                Esta temporada, de los que venían subiendo, el 54 % acabó bajando tras un partido de 0 a 2 puntos, y solo el 5 % tras
                uno de 7 o más.
              </p>
              <p>
                Cuenta con vender un 5 % por encima de su valor. Si quedan menos de cinco ofertas antes del partido, con algo menos:
                hay menos donde elegir.
              </p>
              <p>Por debajo de 1 M€ y con entrenadores acierta menos.</p>
              {leyenda}
            </Info>
          </div>
          <div className="space-y-1">
            <Selector etiqueta="Puja rentable" opciones={PLAZOS} valor={plazo} onCambio={setPlazo} />
            <p className="text-right text-xs text-neutral-400">{plazo === "partido" && antesDeLaJornada ? `${(datos?.miEquipo?.saldo ?? 0) < 0 ? "Estás" : "Con tus pujas pendientes te quedarías"} en negativo: cuenta con venderlo antes de la jornada.` : PISTAS[plazo]}</p>
          </div>
          {visibles.length === 0 && (
            <p className="text-sm text-neutral-400">
              {vendedor === "laliga" ? "LaLiga no vende a nadie ahora." : "Ningún mánager vende a nadie ahora."}
            </p>
          )}
          <ul className={REJILLA}>
            {visibles.map((o) => (
              <TarjetaOferta key={o.jugador.id} o={o} plazo={plazo} ahora={ahora} rendimiento={rendimiento(o.jugador.id)} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
