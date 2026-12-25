"use client";

import { useEffect, useState } from "react";

/** Una elección entre varias que recuerda este navegador. */
export function useGuardado<T extends string>(clave: string, ids: readonly T[], inicial: T): [T, (id: T) => void] {
  const [valor, setValor] = useState(inicial);
  useEffect(() => {
    // Tras pintar: en la página ya generada no hay localStorage.
    const leer = () => {
      const id = ids.find((x) => x === localStorage.getItem(clave));
      if (id) setValor(id);
    };
    leer();
  }, [clave, ids]);
  return [
    valor,
    (id) => {
      localStorage.setItem(clave, id);
      setValor(id);
    },
  ];
}
