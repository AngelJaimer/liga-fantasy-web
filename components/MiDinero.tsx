import { useState } from "react";
import Bloqueado from "@/components/Bloqueado";
import Dato from "@/components/Dato";
import SaldoAMano from "@/components/SaldoAMano";
import { Importe, TARJETA } from "@/components/Ui";
import { hace } from "@/lib/formato";
import { estimadoDe } from "@/lib/invitado";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { margenDeuda } from "@/lib/pagadores";

const Cifra = ({ n, rojo = n < 0 }: { n: number; rojo?: boolean }) => (
  <span className={`font-cifra text-2xl font-semibold ${rojo ? "text-red-400" : ""}`}><Importe n={n} /></span>
);

/** Con el enlace de la liga el saldo no llega: se puede escribir para que los consejos lo tengan en cuenta. */
function SinSaldo({ datos, equipoId }: { datos: DatosVivos; equipoId: string }) {
  const estimado = estimadoDe(datos, equipoId);
  return (
    <div className="space-y-3">
      <Bloqueado titulo="Tu saldo exacto, siempre al día">
        LaLiga solo se lo enseña a tu cuenta.{" "}
        {estimado && (
          <>
            Por los movimientos de la liga, te calculamos entre <Importe n={estimado.bajo} /> y <Importe n={estimado.alto} />.{" "}
          </>
        )}
        Sin conectarla, puedes escribirlo tú y los consejos contarán solo con lo que puedes pagar. Se queda en este navegador.
      </Bloqueado>
      <SaldoAMano />
    </div>
  );
}

function EscritoAMano() {
  const { yo, ahora, apuntarSaldo } = useLiga();
  const [cambiando, setCambiando] = useState(false);
  return (
    <div className="space-y-2 border-t border-neutral-800 pt-3 text-sm text-neutral-400">
      <p>
        Saldo escrito por ti {hace(Math.max(0, ahora - (yo.saldoEn ?? ahora)))}. Cámbialo cuando compres, vendas o pujes.{" "}
        <button type="button" onClick={() => setCambiando(!cambiando)} className="py-1 text-neutral-100 underline underline-offset-4">
          {cambiando ? "Cancelar" : "Cambiar"}
        </button>{" "}
        <button type="button" onClick={() => apuntarSaldo(null)} className="ml-2 py-1 text-neutral-100 underline underline-offset-4">
          Quitar
        </button>
      </p>
      {cambiando && <SaldoAMano alGuardar={() => setCambiando(false)} />}
    </div>
  );
}

/** Lo que vale el equipo conectado y hasta dónde puede endeudarse para pujar. */
export default function MiDinero({ datos, pedirSaldo = false }: { datos: DatosVivos | null; /** Si no se sabe, ofrecer escribirlo. */ pedirSaldo?: boolean }) {
  const { invitado } = useLiga();
  const mio = datos?.miEquipo;
  const valor = datos?.equipos.find((e) => e.id === mio?.id)?.valor;
  const deuda = margenDeuda(valor);
  if (invitado && pedirSaldo && mio && mio.saldo === null) return <SinSaldo datos={datos!} equipoId={mio.id} />;
  if (!mio || mio.saldo === null || valor == null || deuda === null) return null;
  const disponible = mio.disponible ?? mio.saldo;
  const pujado = mio.saldo - disponible;
  const queda = disponible + deuda;
  return (
    <section aria-label="Mi equipo" className={`${TARJETA} space-y-3`}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Dato titulo="Valor de mi equipo"><Cifra n={valor} /></Dato>
        <Dato titulo="Mi saldo">
          <Cifra n={mio.saldo} />
          {pujado > 0 && <span className="block text-sm text-neutral-400">y <Importe n={pujado} /> en pujas</span>}
        </Dato>
        <Dato titulo="Deuda máxima (20 %)"><Cifra n={deuda} /></Dato>
        <Dato titulo="Me queda para pujar"><Cifra n={Math.max(0, queda)} rojo={queda <= 0} /></Dato>
      </div>
      <p className="text-sm text-neutral-400">
        {disponible < 0 && "Vuelve a cero antes de que empiece la jornada o no puntuarás. "}
        Robar y subir cláusulas se paga solo con saldo: en negativo no puedes.
      </p>
      {invitado && <EscritoAMano />}
    </section>
  );
}
