"use client";

import { useEffect, useState } from "react";

/** Pestaña guardada en la dirección (#saldos): sobrevive a recargar y se puede compartir. */
export function usePestana<T extends string>(ids: readonly T[], inicial: T): [T, (id: T) => void] {
  const [pestana, setPestana] = useState(inicial);
  useEffect(() => {
    const leer = () => {
      const id = ids.find((x) => x === location.hash.slice(1));
      if (id) setPestana(id);
    };
    leer();
    window.addEventListener("hashchange", leer);
    return () => window.removeEventListener("hashchange", leer);
  }, [ids]);
  return [
    pestana,
    (id) => {
      history.replaceState(history.state, "", `#${id}`);
      setPestana(id);
    },
  ];
}
