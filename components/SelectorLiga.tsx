"use client";

import Campo, { CONTROL } from "@/components/Campo";
import type { LigaSeguida } from "@/lib/ligaViva";

/** Solo aparece si se sigue más de una liga. */
export default function SelectorLiga({
  ligas, ligaId, onElegir,
}: {
  ligas: LigaSeguida[]; ligaId: string | null; onElegir: (id: string) => void;
}) {
  if (ligas.length < 2) return null;
  return (
    <div className="max-w-xs">
      <Campo titulo="Liga">
        <select value={ligaId ?? ""} onChange={(e) => onElegir(e.target.value)} className={CONTROL}>
          {ligas.map((l, i) => (
            <option key={l.id} value={i === 0 ? "" : l.id}>
              {l.nombre}
            </option>
          ))}
        </select>
      </Campo>
    </div>
  );
}
