"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ClaveIncorrecta,
  LIGA_API_URL,
  cargarLiga,
  cargarLigas,
  cargarProyecciones,
  type DatosVivos,
  type LigaSeguida,
} from "./ligaViva";
import { CLAVE_GUARDADA, esPersonal } from "./cuenta";
import type { Proyecciones } from "./robos";

const ELEGIDA = "liga-fantasy-liga";
const REFRESCO_MS = 5 * 60_000;

type Valor = {
  clave: string | null;
  /** Liga que se mira en toda la web: vacío es la principal; null, aún sin leer del navegador. */
  ligaId: string | null;
  ligas: LigaSeguida[];
  elegirLiga: (id: string) => void;
  datos: DatosVivos | null;
  proy: Proyecciones | null;
  sinProyecciones: boolean;
  error: string | null;
  ahora: number;
  guardarClave: (c: string) => void;
  /** Quita la clave de este navegador. */
  salir: () => void;
  /** Vuelve a leer las ligas y los datos, tras cambiar algo en la cuenta. */
  recargar: () => void;
  /** Cambia con cada `recargar`: las páginas con datos propios los vuelven a leer. */
  vuelta: number;
  /** Los premios en euros son de un solo grupo; null, aún sin saber. */
  conPremios: boolean | null;
};

const Contexto = createContext<Valor | null>(null);

/** Vive en el layout: al cambiar de página no se vuelve a descargar ni a elegir nada. */
export function LigaProvider({ children }: { children: ReactNode }) {
  const [clave, setClave] = useState<string | null>(null);
  const [ligaId, setLigaId] = useState<string | null>(null);
  const [ligas, setLigas] = useState<LigaSeguida[]>([]);
  const [datos, setDatos] = useState<DatosVivos | null>(null);
  const [proy, setProy] = useState<Proyecciones | null>(null);
  const [sinProyecciones, setSinProyecciones] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(0);
  const [vuelta, setVuelta] = useState(0);
  const [ligasLeidas, setLigasLeidas] = useState(false);

  useEffect(() => {
    // localStorage no existe durante el build estático: se lee ya montado.
    const guardada = localStorage.getItem(CLAVE_GUARDADA);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClave(guardada);
    // Las demás ligas necesitan la clave: sin ella solo se ve la principal.
    setLigaId(guardada ? (localStorage.getItem(ELEGIDA) ?? "") : "");
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30_000);
    cargarProyecciones().then(setProy, () => setSinProyecciones(true));
    return () => clearInterval(reloj);
  }, []);

  const elegirLiga = useCallback((id: string) => {
    localStorage.setItem(ELEGIDA, id);
    setDatos(null);
    setError(null);
    setLigaId(id);
  }, []);

  // Con otra clave cambian las ligas: no puede quedar nada de la anterior.
  const cambiarClave = useCallback((c: string | null) => {
    if (c) localStorage.setItem(CLAVE_GUARDADA, c);
    else localStorage.removeItem(CLAVE_GUARDADA);
    localStorage.removeItem(ELEGIDA);
    setError(null);
    setDatos(null);
    setLigas([]);
    setLigasLeidas(false);
    setLigaId("");
    setClave(c);
  }, []);
  const guardarClave = useCallback((c: string) => cambiarClave(c), [cambiarClave]);
  const salir = useCallback(() => cambiarClave(null), [cambiarClave]);
  const recargar = useCallback(() => setVuelta((n) => n + 1), []);

  useEffect(() => {
    if (!clave || !LIGA_API_URL) return;
    let vigente = true;
    cargarLigas(clave).then(
      (l) => {
        if (!vigente) return;
        setLigas(l);
        setLigasLeidas(true);
        // Si se dejó de seguir la elegida, se vuelve a la principal.
        const guardada = localStorage.getItem(ELEGIDA);
        if (guardada && !l.slice(1).some((x) => x.id === guardada)) elegirLiga("");
      },
      // Con un Worker anterior solo hay una liga y no hace falta elegir.
      () => {}
    );
    return () => {
      vigente = false;
    };
  }, [clave, elegirLiga, vuelta]);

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
        if (e instanceof ClaveIncorrecta) cambiarClave(null);
        setError(e instanceof Error ? e.message : "Error desconocido");
      }
    };
    cargar();
    const id = setInterval(cargar, REFRESCO_MS);
    return () => {
      vigente = false;
      clearInterval(id);
    };
  }, [clave, ligaId, vuelta, cambiarClave]);

  const elegida = ligas.find((l, i) => (ligaId ? l.id === ligaId : i === 0));
  const conPremios = !esPersonal(clave) ? ligaId === "" : ligasLeidas ? (elegida?.premios ?? false) : null;

  const valor = useMemo(
    () => ({ clave, ligaId, ligas, elegirLiga, datos, proy, sinProyecciones, error, ahora, guardarClave, salir, recargar, vuelta, conPremios }),
    [clave, ligaId, ligas, elegirLiga, datos, proy, sinProyecciones, error, ahora, guardarClave, salir, recargar, vuelta, conPremios]
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Lo común a toda la web, más el equipo elegido en esta página. */
export function useLiga() {
  const comun = useContext(Contexto);
  if (!comun) throw new Error("useLiga necesita LigaProvider");
  const [elegido, setElegido] = useState({ ligaId: "", equipo: "" });
  const { datos, ligaId } = comun;
  return {
    ...comun,
    /** El de la cuenta conectada, salvo que en esta página se elija otro. No se guarda. */
    miEquipo: (elegido.ligaId === ligaId && elegido.equipo) || (datos?.miEquipo?.id ?? ""),
    elegirEquipo: (equipo: string) => setElegido({ ligaId: ligaId ?? "", equipo }),
  };
}
