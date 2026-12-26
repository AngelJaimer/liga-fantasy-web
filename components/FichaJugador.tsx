import { useState, type ReactNode } from "react";
import MiniValor from "@/components/MiniValor";
import Dato from "@/components/Dato";
import Rendimiento from "@/components/Rendimiento";
import { Cambio, Flecha, Importe, Jugador, TARJETA } from "@/components/Ui";
import type { Rendimiento as DatosRendimiento } from "@/lib/rendimiento";
import type { Tendencia } from "@/lib/robos";

/** La misma ficha en todo el mercado: quién es, la cifra que decide, cómo va y tres datos. El resto, al abrirla. */
export default function FichaJugador({
  jugador, duenoTexto, junto, cifra, rendimiento, primero, valor, tercero, detalle,
}: {
  jugador: { nombre: string; club: string | null; posicion: string | null; estado?: string | null };
  duenoTexto?: ReactNode;
  /** Etiqueta al lado del nombre. */
  junto?: ReactNode;
  cifra: { valor: ReactNode; pie: ReactNode; color?: string };
  rendimiento: DatosRendimiento | null;
  /** Lo que cuesta. */
  primero: ReactNode;
  valor: { hoy: number | null; cambio: number | null; tendencia: Tendencia | null };
  tercero: ReactNode;
  detalle: () => ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <li className={`${TARJETA} space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <Jugador {...jugador} junto={junto}>
          {duenoTexto && <> · {duenoTexto}</>}
        </Jugador>
        <div className="shrink-0 text-right">
          <div className={`font-cifra text-2xl font-semibold leading-tight tabular-nums ${cifra.color ?? ""}`}>{cifra.valor}</div>
          <div className="text-xs text-neutral-400">{cifra.pie}</div>
        </div>
      </div>
      <Rendimiento r={rendimiento} />
      <div className="flex items-end gap-2 border-t border-neutral-800 pt-3">
        <div className="grid min-w-0 flex-1 grid-cols-[1.25fr_1.15fr_1fr] gap-3">
          {primero}
          <Dato titulo="Valor">
            <Importe n={valor.hoy} />
            <span className="flex items-center gap-1.5 leading-5">
              <Cambio n={valor.cambio} />
              <MiniValor valores={valor.tendencia?.valores} />
            </span>
          </Dato>
          {tercero}
        </div>
        <button
          type="button"
          aria-expanded={abierta}
          aria-label={`${abierta ? "Cerrar" : "Ver"} detalle de ${jugador.nombre}`}
          onClick={() => setAbierta(!abierta)}
          className="-mb-2 -mr-3 grid size-11 shrink-0 place-items-center rounded-full hover:bg-neutral-800"
        >
          <Flecha className={abierta ? "rotate-180" : ""} />
        </button>
      </div>
      {abierta && detalle()}
    </li>
  );
}
