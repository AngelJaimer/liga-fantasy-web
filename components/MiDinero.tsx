import Dato from "@/components/Dato";
import { Importe, TARJETA } from "@/components/Ui";
import type { DatosVivos } from "@/lib/ligaViva";
import { margenDeuda } from "@/lib/pagadores";

const Cifra = ({ n, rojo = n < 0 }: { n: number; rojo?: boolean }) => (
  <span className={`font-cifra text-2xl font-semibold ${rojo ? "text-red-400" : ""}`}><Importe n={n} /></span>
);

/** Lo que vale el equipo conectado y hasta dónde puede endeudarse para pujar. */
export default function MiDinero({ datos }: { datos: DatosVivos | null }) {
  const mio = datos?.miEquipo;
  const valor = datos?.equipos.find((e) => e.id === mio?.id)?.valor;
  const deuda = margenDeuda(valor);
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
    </section>
  );
}
