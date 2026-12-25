"use client";

import { useEffect } from "react";

/** Dónde está ahora cada pestaña de la antigua «Mi liga», por si alguien la tiene guardada. */
const AHORA: Record<string, string> = {
  "#robos": "/mercado#robos",
  "#cuenta": "/mercado#cuenta",
  "#saldos": "/inteligencia#saldos",
  "#tabla": "/#tabla",
};

export default function LigaPage() {
  useEffect(() => {
    location.replace(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${AHORA[location.hash] ?? "/mercado#robos"}`);
  }, []);
  return <p className="text-sm text-neutral-400">Esta página ha cambiado de sitio…</p>;
}
