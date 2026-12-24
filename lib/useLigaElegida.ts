"use client";

import { useCallback, useEffect, useState } from "react";
import { cargarLigas, type LigaSeguida } from "./ligaViva";

export const CLAVE_LECTURA = "liga-fantasy-clave-lectura";
const ELEGIDA = "liga-fantasy-liga";

/** Qué liga se está mirando, igual en todas las páginas. Vacío es la principal. */
export function useLigaElegida() {
  const [clave, setClave] = useState<string | null>(null);
  /** null hasta leer lo guardado en el navegador. */
  const [ligaId, setLigaId] = useState<string | null>(null);
  const [ligas, setLigas] = useState<LigaSeguida[]>([]);

  useEffect(() => {
    // localStorage no existe durante el build estático: se lee ya montado.
    const guardada = localStorage.getItem(CLAVE_LECTURA);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClave(guardada);
    // Las demás ligas necesitan la clave: sin ella solo se ve la principal.
    setLigaId(guardada ? (localStorage.getItem(ELEGIDA) ?? "") : "");
  }, []);

  const elegir = useCallback((id: string) => {
    localStorage.setItem(ELEGIDA, id);
    setLigaId(id);
  }, []);

  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    cargarLigas(clave).then(
      (l) => {
        if (!vigente) return;
        setLigas(l);
        // Si se dejó de seguir la elegida, se vuelve a la principal.
        const guardada = localStorage.getItem(ELEGIDA);
        if (guardada && !l.slice(1).some((x) => x.id === guardada)) elegir("");
      },
      // Con un Worker anterior solo hay una liga y no hace falta elegir.
      () => {}
    );
    return () => {
      vigente = false;
    };
  }, [clave, elegir]);

  return { clave, setClave, ligaId, ligas, elegirLiga: elegir };
}
