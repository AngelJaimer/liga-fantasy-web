import { useState, type FormEvent } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import { BOTON, TARJETA } from "@/components/Ui";
import { claveDe } from "@/lib/invitado";
import { useLiga } from "@/lib/LigaProvider";

/** Para entrar sin abrir el enlace: en el icono de la pantalla de inicio del iPhone no se puede. */
export default function PedirClave() {
  const { error, guardarClave } = useLiga();
  const [valor, setValor] = useState("");
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const clave = claveDe(valor);
    if (clave) guardarClave(clave);
  };
  return (
    <form onSubmit={enviar} className={`${TARJETA} max-w-md space-y-3`}>
      <div>
        <h2 className="font-cifra text-2xl font-semibold">Entra con el enlace de tu liga</h2>
        <p className="text-sm text-neutral-400">
          Pídeselo a quien lleva la liga. Sirve en el móvil y no necesitas cuenta. Ábrelo o pégalo aquí.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <Campo titulo="Enlace de la liga o clave">
        <input type="password" value={valor} onChange={(e) => setValor(e.target.value)} autoComplete="off" className={CONTROL} />
      </Campo>
      <button className={`w-full ${BOTON}`}>Entrar</button>
    </form>
  );
}
