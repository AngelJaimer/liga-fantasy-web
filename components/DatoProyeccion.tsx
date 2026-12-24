import Dato from "@/components/Dato";
import { eur } from "@/lib/formato";
import type { Proyeccion } from "@/lib/robos";

/** Proyección a 14 días, con la de 7 y 30 debajo. */
export default function DatoProyeccion({ p }: { p: Proyeccion | null }) {
  return (
    <Dato titulo="Proyección 14 d">
      {eur(p?.[14] ?? null)}
      {p && (
        <div className="text-xs text-neutral-400">
          <div>7 d: {eur(p[7])}</div>
          <div>30 d: {eur(p[30])}</div>
        </div>
      )}
    </Dato>
  );
}
