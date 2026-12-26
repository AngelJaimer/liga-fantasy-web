import { Importe, Info } from "@/components/Ui";
import { ESTILOS, type Balance, type Estilo, type Modo } from "@/lib/estilos";

const IDS = Object.keys(ESTILOS) as Estilo[];
const OPCIONES: (readonly [Modo, string])[] = [...IDS.map((id) => [id, ESTILOS[id].nombre] as const), ["cabron", "Cabrón"]];

/** Elegir cuánto riesgo correr o ir a por un rival, y qué riesgo conviene ahora mismo. */
export default function EstiloRiesgo({ modo, onCambio, balance }: { modo: Modo; onCambio: (m: Modo) => void; balance: Balance | null }) {
  return (
    <section aria-label="Estilo de juego">
      {/* Los cuatro a la vista, también en un móvil estrecho. */}
      <div role="group" aria-label="Modo" className="flex rounded-full bg-neutral-900 p-1 text-sm sm:w-fit">
        {OPCIONES.map(([id, nombre]) => (
          <button
            key={id}
            type="button"
            aria-pressed={modo === id}
            onClick={() => onCambio(id)}
            className="min-h-10 grow whitespace-nowrap rounded-full px-1.5 text-neutral-300 hover:text-neutral-50 aria-pressed:bg-neutral-100 aria-pressed:font-medium aria-pressed:text-neutral-950 sm:px-5"
          >
            {nombre}
          </button>
        ))}
      </div>
      {/* El modo Cabrón trae su propia línea y su ayuda. */}
      {modo !== "cabron" && <div className="flex items-center justify-between gap-2 pt-1">
        <p className="text-sm text-neutral-400">
          {!balance ? "Cuánto te quieres arriesgar" : balance.conviene === modo ? "Es lo que más te conviene ahora" : (
            <>
              Ahora te conviene más{" "}
              <button type="button" onClick={() => onCambio(balance.conviene)} className="py-1 text-neutral-100 underline underline-offset-4">
                {ESTILOS[balance.conviene].nombre.toLowerCase()}
              </button>
            </>
          )}
        </p>
        <Info titulo="Modos">
          {IDS.map((id) => <p key={id}><b>{ESTILOS[id].nombre}.</b> {ESTILOS[id].explicacion}</p>)}
          <p><b>Cabrón.</b> En vez de mirar por tu equipo, busca a quién robar para que un rival no pueda alinear un once completo.</p>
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
      </div>}
    </section>
  );
}
