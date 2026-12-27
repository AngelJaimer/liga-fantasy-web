import { useState } from "react";
import Bloqueado from "@/components/Bloqueado";
import Dato from "@/components/Dato";
import SaldoAMano from "@/components/SaldoAMano";
import { ENLACE, Flecha, Hoja, Importe } from "@/components/Ui";
import { fechaHora, hace } from "@/lib/formato";
import { estimadoDe } from "@/lib/invitado";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { margenDeuda } from "@/lib/pagadores";

const Cifra = ({ n, rojo = n < 0 }: { n: number; rojo?: boolean }) => (
  <span className={`font-cifra text-xl font-semibold leading-tight ${rojo ? "text-red-400" : ""}`}><Importe n={n} /></span>
);
const TIRA = "flex min-h-16 w-full items-center gap-3 rounded-2xl bg-neutral-900 px-4 py-3 text-left hover:bg-neutral-800";

/** Con el enlace de la liga el saldo no llega: se puede escribir para que los consejos lo tengan en cuenta. */
function SinSaldo({ datos, equipoId }: { datos: DatosVivos; equipoId: string }) {
  const [abierta, setAbierta] = useState(false);
  const estimado = estimadoDe(datos, equipoId);
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)} className={TIRA}>
        <span className="flex-1">
          <span className="block font-medium">Escribe tu saldo</span>
          <span className="text-sm text-neutral-400">Y verás solo lo que puedes pagar</span>
        </span>
        <Flecha className="-rotate-90" />
      </button>
      {abierta && (
        <Hoja titulo="Tu saldo" alCerrar={() => setAbierta(false)}>
          <div className="space-y-4 pt-2">
            {estimado && (
              <p className="text-sm text-neutral-300">
                Te calculamos entre <Importe n={estimado.bajo} /> y <Importe n={estimado.alto} />.
              </p>
            )}
            <SaldoAMano alGuardar={() => setAbierta(false)} />
            <p className="text-sm text-neutral-400">Se queda en este navegador: no lo ve nadie más.</p>
            <Bloqueado titulo="Tu saldo exacto, siempre al día">LaLiga solo se lo enseña a tu cuenta conectada.</Bloqueado>
          </div>
        </Hoja>
      )}
    </>
  );
}

function EscritoAMano({ alGuardar }: { alGuardar: () => void }) {
  const { yo, ahora, apuntarSaldo } = useLiga();
  return (
    <div className="space-y-3 border-t border-neutral-800 pt-4 text-sm text-neutral-400">
      <p>
        Lo escribiste {hace(Math.max(0, ahora - (yo.saldoEn ?? ahora)))}. Cámbialo cuando compres, vendas o pujes.
      </p>
      <SaldoAMano alGuardar={alGuardar} />
      <button type="button" onClick={() => { apuntarSaldo(null); alGuardar(); }} className={ENLACE}>Quitar mi saldo</button>
    </div>
  );
}

/** Lo que se tiene y lo que queda para pujar, en una línea. La cuenta completa, al pulsar. */
export default function MiDinero({ datos, pedirSaldo = false }: { datos: DatosVivos | null; /** Si no se sabe, ofrecer escribirlo. */ pedirSaldo?: boolean }) {
  const { invitado } = useLiga();
  const [abierta, setAbierta] = useState(false);
  const mio = datos?.miEquipo;
  const valor = datos?.equipos.find((e) => e.id === mio?.id)?.valor;
  const deuda = margenDeuda(valor);
  if (invitado && pedirSaldo && mio && mio.saldo === null) return <SinSaldo datos={datos!} equipoId={mio.id} />;
  if (!mio || mio.saldo === null || valor == null || deuda === null) return null;
  const disponible = mio.disponible ?? mio.saldo;
  const pujado = mio.saldo - disponible;
  const queda = Math.max(0, disponible + deuda);
  const empieza = datos?.semana?.empieza;
  const plazo = empieza ? `del ${fechaHora(Date.parse(empieza))}` : "de la jornada";
  const cuenta: [string, number][] = [
    ["Tu saldo", mio.saldo],
    ...(pujado > 0 ? [["En pujas", -pujado] as [string, number]] : []),
    ["Deuda que deja LaLiga", deuda],
  ];
  return (
    <section aria-label="Mi dinero" className="space-y-2">
      <button type="button" onClick={() => setAbierta(true)} className={TIRA}>
        <span className="grid min-w-0 flex-1 grid-cols-3 gap-3">
          <Dato titulo="Saldo"><Cifra n={mio.saldo} /></Dato>
          <Dato titulo="Para pujar"><Cifra n={queda} rojo={queda === 0} /></Dato>
          <Dato titulo="Mi equipo"><Cifra n={valor} /></Dato>
        </span>
        <Flecha className="-rotate-90" />
      </button>
      {mio.saldo < 0 ? (
        <p className="px-4 text-sm text-amber-200">Vuelve a cero antes {plazo} o no puntuarás.</p>
      ) : disponible < 0 && (
        <p className="px-4 text-sm text-neutral-300">
          Si ganas todas tus pujas (<Importe n={pujado} />), te quedarás en <Importe n={disponible} /> y tendrás que vender antes {plazo}.
        </p>
      )}
      {abierta && (
        <Hoja titulo="Tu dinero" alCerrar={() => setAbierta(false)}>
          <div className="space-y-4 pt-2">
            <dl className="grid grid-cols-[1fr_auto] gap-y-2">
              {cuenta.map(([titulo, n]) => (
                <div key={titulo} className="contents">
                  <dt className="text-neutral-300">{titulo}</dt>
                  <dd className="text-right"><Importe n={n} signo /></dd>
                </div>
              ))}
              <div className="contents font-semibold">
                <dt className="border-t border-neutral-700 pt-2">Te queda para pujar</dt>
                <dd className="border-t border-neutral-700 pt-2 text-right"><Importe n={queda} /></dd>
              </div>
            </dl>
            <p className="text-sm text-neutral-400">
              LaLiga deja deber hasta el 20 % de lo que vale tu equipo. Robar y subir cláusulas se paga solo con saldo: en negativo
              no puedes.
            </p>
            {invitado && <EscritoAMano alGuardar={() => setAbierta(false)} />}
          </div>
        </Hoja>
      )}
    </section>
  );
}
