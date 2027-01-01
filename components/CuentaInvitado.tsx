import Link from "next/link";
import ElegirEquipo from "@/components/ElegirEquipo";
import EstadoLiga from "@/components/EstadoLiga";
import SaldoAMano from "@/components/SaldoAMano";
import { CONTROL } from "@/components/Campo";
import { BOTON, BOTON_SUAVE, TARJETA, Titulo } from "@/components/Ui";
import { eur, hace } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";

const EXTRAS = [
  ["Tu saldo exacto", "Siempre al día, con tus pujas y lo que te queda para gastar."],
  ["Las ofertas que recibes", "Cuáles aceptar y cuáles esperar."],
  ["Avisos en Telegram", "Antes de un robo que puedes pagar, antes de que te quiten a alguien y cuando salgan los onces oficiales."],
  ["Tus otras ligas", "Hasta dos de Primera."],
];

/** La cuenta de quien entró con el enlace de una liga: su equipo, su saldo y lo que ganaría conectándose. */
export default function CuentaInvitado() {
  const { datos, ahora, yo, elegirYo, apuntarSaldo, salir } = useLiga();
  const mio = datos?.miEquipo;
  if (!datos || !mio) {
    return (
      <div className="max-w-2xl space-y-5">
        <Titulo>{datos?.liga ?? "Tu liga"}</Titulo>
        {datos ? <ElegirEquipo /> : <EstadoLiga />}
      </div>
    );
  }
  return (
    <div className="max-w-2xl space-y-5">
      <Titulo>{datos.liga}</Titulo>

      <section className={`${TARJETA} space-y-4`}>
        <label className="block space-y-1">
          <span className="text-sm text-neutral-400">Tu equipo</span>
          <select className={CONTROL} value={mio.id} onChange={(e) => elegirYo(e.target.value)}>
            {datos.equipos.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </label>
        <Link href="/inteligencia" className={`${BOTON} inline-flex items-center`}>Ver qué hacer ahora</Link>
        <details className="text-sm text-neutral-300">
          <summary className="w-fit py-1">
            {mio.saldo === null ? "Escribir mi saldo" : `Saldo escrito: ${eur(mio.saldo)}, ${hace(Math.max(0, ahora - (yo.saldoEn ?? ahora)))}`}
          </summary>
          <div className="space-y-2 pt-2">
            <p className="text-neutral-400">
              Así los consejos cuentan solo con lo que puedes pagar. Se queda en este navegador: no lo ve nadie más.
            </p>
            <SaldoAMano />
            {mio.saldo !== null && (
              <button type="button" onClick={() => apuntarSaldo(null)} className="py-1 underline underline-offset-4">Quitar el saldo</button>
            )}
          </div>
        </details>
      </section>

      <section className={`${TARJETA} space-y-3`}>
        <h2 className="font-cifra text-xl font-semibold">Qué ganas si conectas tu cuenta</h2>
        <ul className="space-y-3 text-neutral-400">
          {EXTRAS.map(([titulo, texto]) => (
            <li key={titulo} className="flex gap-3">
              <svg viewBox="0 0 20 20" aria-hidden className="mt-1 size-4 shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-width:1.75]">
                <path d="M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9" />
              </svg>
              <div>
                <h3 className="font-medium text-neutral-300">{titulo}</h3>
                <p className="text-sm">{texto}</p>
              </div>
            </li>
          ))}
        </ul>
        <details className="text-sm text-neutral-300">
          <summary className="w-fit py-2">Cómo conectarla</summary>
          <ol className="list-outside list-decimal space-y-1 pl-5">
            <li>Pide una invitación a quien te pasó el enlace. Hay pocas plazas.</li>
            <li>Ábrela en un ordenador con Chrome y sigue los pasos. Solo hace falta esa vez.</li>
            <li>Al terminar tendrás un enlace privado para usarla en el móvil.</li>
          </ol>
          <p className="pt-2 text-neutral-400">
            El ordenador hace falta porque en el móvil el login de LaLiga solo lo puede terminar su app. Mientras, este enlace te sigue
            funcionando.
          </p>
        </details>
      </section>

      <button type="button" onClick={salir} className={BOTON_SUAVE}>Salir en este navegador</button>
    </div>
  );
}
