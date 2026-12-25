import { Importe, Segmentos, TARJETA } from "@/components/Ui";
import { ESTILOS, type Balance, type Estilo } from "@/lib/estilos";

const OPCIONES = (Object.keys(ESTILOS) as Estilo[]).map((id) => [id, ESTILOS[id].nombre] as const);

/** Elegir cuánto riesgo correr, con lo que se gana y se arriesga ahora mismo. */
export default function EstiloRiesgo({ estilo, onCambio, balance }: { estilo: Estilo; onCambio: (e: Estilo) => void; balance: Balance | null }) {
  return (
    <section aria-label="Estilo de juego" className={`${TARJETA} space-y-3`}>
      <h2 className="font-cifra text-xl font-semibold">Cuánto te quieres arriesgar</h2>
      <Segmentos opciones={OPCIONES} valor={estilo} onCambio={onCambio} etiqueta="Estilo" />
      <p className="text-sm text-neutral-300">{ESTILOS[estilo].explicacion}</p>
      {balance && (
        <div className="space-y-2 border-t border-neutral-800 pt-3 text-sm">
          <p>
            Ahora te conviene <span className="font-semibold">{ESTILOS[balance.conviene].nombre.toLowerCase()}</span>:{" "}
            {balance.porque.charAt(0).toLowerCase() + balance.porque.slice(1)}.
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-neutral-400">
            <dt>Ganarías con toda la deuda hasta la jornada</dt>
            <dd className="text-right text-emerald-400"><Importe n={balance.gana} /></dd>
            <dt>Arriesgas con los que no puedes blindar</dt>
            <dd className={`text-right ${balance.arriesga > 0 ? "text-red-400" : ""}`}><Importe n={balance.arriesga} /></dd>
          </dl>
          {balance.expuestos.length > 0 && (
            <p className="text-neutral-400">
              Sin blindaje: {balance.expuestos.slice(0, 4).join(", ")}
              {balance.expuestos.length > 4 && ` y ${balance.expuestos.length - 4} más`}.
              {balance.rapidos.length > 0 && ` Roban en cuanto se abren: ${balance.rapidos.join(", ")}.`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
