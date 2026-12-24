"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import { Aviso, BOTON, Cargando } from "@/components/Ui";
import { esPersonal } from "@/lib/cuenta";
import { LIGA_API_URL } from "@/lib/ligaViva";
import { useLiga } from "@/lib/LigaProvider";

const DATOS_VIEJOS_MS = 2 * 3_600_000;

function PedirClave({ error, onClave }: { error: string | null; onClave: (c: string) => void }) {
  const [valor, setValor] = useState("");
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (valor.trim()) onClave(valor.trim());
  };
  return (
    <form
      onSubmit={enviar}
      className="max-w-sm space-y-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4"
    >
      <Campo titulo="Clave de lectura (distinta de la contraseña de la web)">
        <input
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          autoComplete="off"
          className={CONTROL}
        />
      </Campo>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className={`w-full ${BOTON}`}>
        Ver datos
      </button>
    </form>
  );
}

/** Lo que falta para ver los datos: conexión, clave, errores o datos viejos. */
export default function EstadoLiga() {
  const { clave, datos, error, ahora, guardarClave } = useLiga();
  if (!LIGA_API_URL) return <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>;
  if (!clave) return <PedirClave error={error} onClave={guardarClave} />;
  return (
    <>
      {error && <Aviso tono="error">No se pudieron leer los datos: {error}</Aviso>}
      {!datos && error && esPersonal(clave) && (
        <p className="text-sm">
          <Link href="/cuenta" className="underline underline-offset-4">Revisa tu cuenta</Link>: puede que falte
          conectar LaLiga o elegir una liga.
        </p>
      )}
      {datos && ahora - Date.parse(datos.actualizadoEn) > DATOS_VIEJOS_MS && (
        <Aviso>Estos datos llevan más de 2 horas sin actualizarse.{datos.aviso && ` ${datos.aviso}`}</Aviso>
      )}
      {!datos && !error && <Cargando que="la liga" />}
    </>
  );
}
