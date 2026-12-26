import { useEffect, useMemo, useState } from "react";
import { alineacionesDe, type Partidos } from "./inteligencia";
import { cargarAlineaciones, cargarPartidos, type FicheroAlineaciones } from "./ligaViva";

/** Los partidos y, para el próximo de cada club, quién es probable que sea titular. */
export function useAlineaciones(ahora: number) {
  const [partidos, setPartidos] = useState<Partidos | null>(null);
  const [sinPartidos, setSinPartidos] = useState(false);
  const [onces, setOnces] = useState<FicheroAlineaciones | null>(null);
  const [sinOnces, setSinOnces] = useState(false);
  useEffect(() => {
    cargarPartidos().then(setPartidos, () => setSinPartidos(true));
    cargarAlineaciones().then(setOnces, () => setSinOnces(true));
  }, []);
  const alineaciones = useMemo(() => alineacionesDe(onces, partidos, ahora), [onces, partidos, ahora]);
  return { partidos, sinPartidos, onces, sinOnces, alineaciones };
}
