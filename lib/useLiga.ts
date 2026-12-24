"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ClaveIncorrecta,
  LIGA_API_URL,
  cargarLiga,
  cargarProyecciones,
  type DatosVivos,
} from "./ligaViva";
import type { Proyecciones } from "./robos";

const CLAVE = "liga-fantasy-clave-lectura";
const MI_EQUIPO = "liga-fantasy-mi-equipo";
const REFRESCO_MS = 5 * 60_000;

/** Datos de la liga, clave de lectura y equipo elegido, comunes a varias páginas. */
export function useLiga() {
  const [clave, setClave] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosVivos | null>(null);
  const [proy, setProy] = useState<Proyecciones | null>(null);
  const [sinProyecciones, setSinProyecciones] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(0);
  const [elegido, setElegido] = useState("");

  useEffect(() => {
    // localStorage no existe durante el build estático: se lee ya montado.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClave(localStorage.getItem(CLAVE));
    setElegido(localStorage.getItem(MI_EQUIPO) ?? "");
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30_000);
    cargarProyecciones().then(setProy, () => setSinProyecciones(true));
    return () => clearInterval(reloj);
  }, []);

  const cargar = useCallback(async (c: string) => {
    try {
      setDatos(await cargarLiga(c));
      setError(null);
    } catch (e) {
      if (e instanceof ClaveIncorrecta) {
        localStorage.removeItem(CLAVE);
        setClave(null);
        setDatos(null);
      }
      setError(e instanceof Error ? e.message : "Error desconocido");
    }
  }, []);

  useEffect(() => {
    if (!clave || !LIGA_API_URL) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar(clave);
    const id = setInterval(() => cargar(clave), REFRESCO_MS);
    return () => clearInterval(id);
  }, [clave, cargar]);

  return {
    clave,
    datos,
    proy,
    sinProyecciones,
    error,
    ahora,
    /** El elegido a mano o, si no hay, el de la cuenta conectada. */
    miEquipo: elegido || (datos?.miEquipo?.id ?? ""),
    guardarClave: (c: string) => {
      localStorage.setItem(CLAVE, c);
      setError(null);
      setClave(c);
    },
    elegirEquipo: (id: string) => {
      localStorage.setItem(MI_EQUIPO, id);
      setElegido(id);
    },
  };
}
