import { Importe, Info, Segmentos } from "@/components/Ui";
import { ESTILOS, type Balance, type Estilo } from "@/lib/estilos";

const IDS = Object.keys(ESTILOS) as Estilo[];
const OPCIONES = IDS.map((id) => [id, ESTILOS[id].nombre] as const);

/** Elegir cuánto riesgo correr, y cuál conviene ahora mismo. */
export default function EstiloRiesgo({ estilo, onCambio, balance }: { estilo: Estilo; onCambio: (e: Estilo) => void; balance: Balance | null }) {
  return (
    <section aria-label="Estilo de juego">
      <div className="flex items-center justify-between gap-2">
        <Segmentos opciones={OPCIONES} valor={estilo} onCambio={onCambio} etiqueta="Cuánto te quieres arriesgar" />
        <Info titulo="Cuánto te quieres arriesgar">
          {IDS.map((id) => <p key={id}><b>{ESTILOS[id].nombre}.</b> {ESTILOS[id].explicacion}</p>)}
          {balance && (
            <>
              <h3 className="pt-2 font-semibold text-neutral-100">Ahora te conviene {ESTILOS[balance.conviene].nombre.toLowerCase()}</h3>
              <p>{balance.porque.charAt(0).toUpperCase() + balance.porque.slice(1)}.</p>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                <dt>Ganarías usando toda la deuda</dt>
                <dd className="text-right text-emerald-400"><Importe n={balance.gana} /></dd>
                <dt>Arriesgas con los que no puedes blindar</dt>
                <dd className={`text-right ${balance.arriesga > 0 ? "text-red-400" : ""}`}><Importe n={balance.arriesga} /></dd>
              </dl>
              {balance.expuestos.length > 0 && (
                <p>
                  Sin blindaje: {balance.expuestos.slice(0, 4).join(", ")}
                  {balance.expuestos.length > 4 && ` y ${balance.expuestos.length - 4} más`}.
                  {balance.rapidos.length > 0 && ` Roban en cuanto se abren: ${balance.rapidos.join(", ")}.`}
                </p>
              )}
              <p>Es orientativo. Quien suele robar en la primera hora cuenta el doble que los demás.</p>
            </>
          )}
        </Info>
      </div>
      {balance && balance.conviene !== estilo && (
        <p className="pt-1 text-sm text-neutral-400">
          Ahora te conviene más{" "}
          <button type="button" onClick={() => onCambio(balance.conviene)} className="py-1 text-neutral-100 underline underline-offset-4">
            {ESTILOS[balance.conviene].nombre.toLowerCase()}
          </button>
        </p>
      )}
    </section>
  );
}
