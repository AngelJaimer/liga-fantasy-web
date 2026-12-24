"use client";

import { useEffect, useState } from "react";
import {
  ClaveIncorrecta,
  LIGA_API_URL,
  cargarLiga,
  cargarProyecciones,
  type DatosVivos,
} from "./ligaViva";
import type { Proyecciones } from "./robos";
import { CLAVE_LECTURA, useLigaElegida } from "./useLigaElegida";

const REFRESCO_MS = 5 * 60_000;

/** Datos de la liga y clave de lectura, comunes a varias páginas, y el equipo elegido en esta. */
export function useLiga() {
  const { clave, setClave, ligaId, ligas, elegirLiga } = useLigaElegida();
  const [datos, setDatos] = useState<DatosVivos | null>(null);
  const [proy, setProy] = useState<Proyecciones | null>(null);
  const [sinProyecciones, setSinProyecciones] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(0);
  const [elegido, setElegido] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30_000);
    cargarProyecciones().then(setProy, () => setSinProyecciones(true));
    return () => clearInterval(reloj);
  }, []);

  useEffect(() => {
    if (!clave || ligaId === null || !LIGA_API_URL) return;
    // Al cambiar de liga, lo que llegue tarde de la anterior no vale.
    let vigente = true;
    const cargar = async () => {
      try {
        const nuevos = await cargarLiga(clave, ligaId);
        if (!vigente) return;
        setDatos(nuevos);
        setError(null);
      } catch (e) {
        if (!vigente) return;
        if (e instanceof ClaveIncorrecta) {
          localStorage.removeItem(CLAVE_LECTURA);
          setClave(null);
          setDatos(null);
        }
        setError(e instanceof Error ? e.message : "Error desconocido");
      }
    };
    cargar();
    const id = setInterval(cargar, REFRESCO_MS);
    return () => {
      vigente = false;
      clearInterval(id);
    };
  }, [clave, ligaId, setClave]);

  return {
    clave,
    ligas,
    ligaId,
    elegirLiga: (id: string) => {
      setDatos(null);
      setError(null);
      setElegido("");
      elegirLiga(id);
    },
    datos,
    proy,
    sinProyecciones,
    error,
    ahora,
    /** El de la cuenta conectada, salvo que en esta página se elija otro. No se guarda. */
    miEquipo: elegido || (datos?.miEquipo?.id ?? ""),
    guardarClave: (c: string) => {
      localStorage.setItem(CLAVE_LECTURA, c);
      setError(null);
      setClave(c);
    },
    elegirEquipo: setElegido,
  };
}
