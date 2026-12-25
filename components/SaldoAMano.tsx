import { useState, type FormEvent } from "react";
import { CONTROL } from "@/components/Campo";
import { BOTON_SUAVE } from "@/components/Ui";
import { leerSaldo } from "@/lib/invitado";
import { useLiga } from "@/lib/LigaProvider";

/** El saldo que LaLiga solo enseña a cada uno, escrito por quien entra con el enlace. */
export default function SaldoAMano({ alGuardar }: { alGuardar?: () => void }) {
  const { apuntarSaldo } = useLiga();
  const [texto, setTexto] = useState("");
  const [negativo, setNegativo] = useState(false);
  const [mal, setMal] = useState(false);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const saldo = leerSaldo(texto, negativo);
    setMal(saldo === null);
    if (saldo === null) return;
    apuntarSaldo(saldo);
    setTexto("");
    alGuardar?.();
  };
  return (
    <form onSubmit={enviar} className="space-y-2 text-sm text-neutral-300">
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1 sm:max-w-56">
          <span className="text-xs text-neutral-400">Tu saldo, en millones</span>
          <input
            value={texto}
            onChange={(e) => { setTexto(e.target.value); setMal(false); }}
            inputMode="decimal"
            placeholder="12,5"
            autoComplete="off"
            aria-invalid={mal}
            className={CONTROL}
          />
        </label>
        <button className={`${BOTON_SUAVE} h-10`}>Guardar</button>
      </div>
      <label className="flex min-h-8 w-fit items-center gap-2">
        <input type="checkbox" checked={negativo} onChange={(e) => setNegativo(e.target.checked)} className="size-4" />
        Estoy en negativo
      </label>
      {mal && <p role="alert" className="text-red-300">Escríbelo así: 12,5 o 12.500.000.</p>}
    </form>
  );
}
