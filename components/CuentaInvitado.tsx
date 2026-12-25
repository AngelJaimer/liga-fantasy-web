import Link from "next/link";
import Bloqueado from "@/components/Bloqueado";
import ElegirEquipo from "@/components/ElegirEquipo";
import EstadoLiga from "@/components/EstadoLiga";
import SaldoAMano from "@/components/SaldoAMano";
import { CONTROL } from "@/components/Campo";
import { BOTON, BOTON_SUAVE, TARJETA, Titulo } from "@/components/Ui";
import { eur, hace } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";

/** La cuenta de quien entró con el enlace de una liga: su equipo, su saldo y lo que ganaría conectándose. */
export default function CuentaInvitado() {
  const { datos, ahora, yo, elegirYo, apuntarSaldo, salir } = useLiga();
  const mio = datos?.miEquipo;
  if (!datos || !mio) {
    return (
      <div className="max-w-2xl space-y-5">
        <Titulo ahora={ahora}>{datos?.liga ?? "Tu liga"}</Titulo>
        {datos ? <ElegirEquipo /> : <EstadoLiga />}
      </div>
    );
  }
  return (
    <div className="max-w-2xl space-y-5">
      <Titulo ahora={ahora}>{datos.liga}</Titulo>

      <section className={`${TARJETA} space-y-4`}>
        <label className="block space-y-1">
          <span className="text-sm text-neutral-400">Tu equipo</span>
          <select className={CONTROL} value={mio.id} onChange={(e) => elegirYo(e.target.value)}>
            {datos.equipos.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </label>
        <Link href="/inteligencia" className={`${BOTON} inline-block`}>Ver qué hacer ahora</Link>
        <details className="text-sm text-neutral-300">
          <summary className="w-fit py-1">
            {mio.saldo === null ? "Escribir mi saldo" : `Saldo escrito: ${eur(mio.saldo)}, ${hace(Math.max(0, ahora - (yo.saldoEn ?? ahora)))}`}
          </summary>
          <div className="space-y-2 pt-2">
            <p className="text-neutral-400">
              Para que los consejos cuenten solo con lo que puedes pagar. Se queda en este navegador: no lo ve nadie más.
            </p>
            <SaldoAMano />
            {mio.saldo !== null && (
              <button type="button" onClick={() => apuntarSaldo(null)} className="py-1 underline underline-offset-4">Quitar el saldo</button>
            )}
          </div>
        </details>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-cifra text-2xl font-semibold">Qué ganas si conectas tu cuenta</h2>
          <p className="max-w-prose text-sm text-neutral-400">
            Con este enlace ya ves la liga entera y los consejos para tu equipo. Esto otro LaLiga solo se lo enseña a cada
            uno:
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Bloqueado enlace={false} titulo="Tu saldo exacto">
            Se actualiza solo, con lo que tienes en pujas y lo que te queda antes del límite de deuda.
          </Bloqueado>
          <Bloqueado enlace={false} titulo="Las ofertas que recibes">
            Cuáles te conviene aceptar y cuáles esperar, y cuándo llega la última antes de la jornada.
          </Bloqueado>
          <Bloqueado enlace={false} titulo="Avisos en Telegram">
            Cinco minutos antes de un robo que puedes pagar, y antes de que te puedan quitar a alguien importante.
          </Bloqueado>
          <Bloqueado enlace={false} titulo="Tus otras ligas">Hasta dos ligas de Primera en las que juegues.</Bloqueado>
        </div>
      </section>

      <section className={`${TARJETA} space-y-2 text-sm text-neutral-300`}>
        <h2 className="font-cifra text-2xl font-semibold text-neutral-100">Cómo conectarla</h2>
        <ol className="list-outside list-decimal space-y-1 pl-5">
          <li>Pide una invitación a quien te pasó el enlace de la liga. Hay pocas plazas.</li>
          <li>Ábrela en un ordenador con Chrome y sigue los pasos. Solo hace falta esa vez.</li>
          <li>Al terminar, en Cuenta tendrás un enlace privado para abrirla también en el móvil.</li>
        </ol>
        <p className="text-neutral-400">
          Hace falta un ordenador porque el login de LaLiga acaba en una dirección que en el móvil solo puede abrir su app.
          Mientras tanto, este enlace te sigue funcionando.
        </p>
      </section>

      <button type="button" onClick={salir} className={BOTON_SUAVE}>Salir en este navegador</button>
    </div>
  );
}
