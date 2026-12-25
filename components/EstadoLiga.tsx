"use client";

import Link from "next/link";
import ElegirEquipo from "@/components/ElegirEquipo";
import PedirClave from "@/components/PedirClave";
import { Aviso, Cargando } from "@/components/Ui";
import { esPersonal } from "@/lib/cuenta";
import { LIGA_API_URL } from "@/lib/ligaViva";
import { useLiga } from "@/lib/LigaProvider";

const DATOS_VIEJOS_MS = 2 * 3_600_000;

/** Lo que falta para ver los datos: conexión, clave, equipo, errores o datos viejos. */
export default function EstadoLiga() {
  const { clave, datos, error, ahora, invitado } = useLiga();
  if (!LIGA_API_URL) return <Aviso>Falta conectar esta página con LaLiga Fantasy.</Aviso>;
  if (!clave) return <PedirClave />;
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
      {invitado && datos && !datos.miEquipo && <ElegirEquipo />}
    </>
  );
}
