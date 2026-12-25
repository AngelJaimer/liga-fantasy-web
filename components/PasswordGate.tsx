"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CLAVE_GUARDADA, esInvitado, esPersonal } from "@/lib/cuenta";
import { CONTROL } from "@/components/Campo";
import { BOTON } from "@/components/Ui";

// Esto NO es seguridad de verdad: el sitio es estático y público, así que
// cualquiera con ganas puede leer este hash en el JS servido y, con tiempo,
// probar contraseñas hasta dar con ella. Es solo un filtro para que no
// entre cualquiera que se tropiece con el enlace — el sitio en sí no tiene
// datos sensibles (apuestas de fútbol entre amigos).
const PASSWORD_HASH_SHA256 =
  "548b7068b87e4982fbf84a1eb39edf15981665719b575a5df3d1cd30c1efa425";
const STORAGE_KEY = "liga-fantasy-unlocked";

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default function PasswordGate({ children }: { children: React.ReactNode }) {
  const [desbloqueado, setDesbloqueado] = useState(false);
  const [comprobando, setComprobando] = useState(true);
  const [valor, setValor] = useState("");
  const [error, setError] = useState(false);
  const ruta = usePathname();

  useEffect(() => {
    // sessionStorage no existe durante el build estático (Node, sin
    // window) — hay que leerlo tras el montaje en el cliente para no
    // desincronizar el HTML exportado del primer render en el navegador.
    // Con cuenta propia o con el enlace de una liga no hace falta la contraseña del grupo.
    const clave = localStorage.getItem(CLAVE_GUARDADA);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDesbloqueado(sessionStorage.getItem(STORAGE_KEY) === "1" || esPersonal(clave) || esInvitado(clave));
    setComprobando(false);
  }, [ruta]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const hash = await sha256Hex(valor.trim());
    if (hash === PASSWORD_HASH_SHA256) {
      sessionStorage.setItem(STORAGE_KEY, "1");
      setDesbloqueado(true);
      setError(false);
    } else {
      setError(true);
    }
  };

  if (comprobando) return null;

  // A la página de cuenta se llega con una invitación, sin contraseña.
  if (!desbloqueado && ruta !== "/cuenta") {
    return (
      <div className="flex-1 flex items-center justify-center px-4">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-sm space-y-4 rounded-xl border border-neutral-800 bg-neutral-900/60 p-6"
        >
          <div>
            <h1 className="font-cifra text-2xl font-semibold">Liga Fantasy</h1>
            <p className="text-sm text-neutral-400 mt-1">
              Solo para el grupo — pide la contraseña si no la tienes.
            </p>
          </div>
          <input
            type="password"
            autoFocus
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setError(false);
            }}
            placeholder="Contraseña"
            aria-label="Contraseña"
            className={CONTROL}
          />
          {error && (
            <p className="text-sm text-red-400">Contraseña incorrecta.</p>
          )}
          <button
            type="submit"
            className={`w-full ${BOTON}`}
          >
            Entrar
          </button>
          <Link href="/cuenta" className="block py-1 text-center text-sm text-neutral-300 underline underline-offset-4">
            Tengo el enlace de mi liga
          </Link>
        </form>
      </div>
    );
  }

  return <>{children}</>;
}
