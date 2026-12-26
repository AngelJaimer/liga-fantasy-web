import { CONTROL } from "@/components/Campo";
import type { DatosVivos } from "@/lib/ligaViva";

type Props = { datos: DatosVivos; miEquipo: string; elegir: (id: string) => void };

/** Para ponerse en el sitio de otro mánager. Solo afecta a la página en la que se elige. */
export default function VerComo({ datos, miEquipo, elegir, titulo = "Ver como otro equipo" }: Props & { titulo?: string }) {
  return (
    <label className="block space-y-1.5 text-sm text-neutral-400">
      <span>{titulo}</span>
      <select className={CONTROL} value={miEquipo} onChange={(e) => elegir(e.target.value)}>
        {!miEquipo && <option value="">Elige el tuyo</option>}
        {datos.equipos.map((e) => (
          <option key={e.id} value={e.id}>{e.nombre}</option>
        ))}
      </select>
    </label>
  );
}

/** Que no se olvide que se está mirando el de otro. Si aún no se sabe cuál es el suyo, lo pregunta. */
export function EquipoAjeno({ datos, miEquipo, elegir }: Props) {
  const propio = datos.miEquipo?.id ?? "";
  if (miEquipo && miEquipo === propio) return null;
  if (!miEquipo) return <VerComo datos={datos} miEquipo="" elegir={elegir} titulo="¿Cuál es tu equipo?" />;
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-neutral-800 px-4 text-sm">
      <span className="min-w-0 truncate">Viendo como <b>{datos.equipos.find((e) => e.id === miEquipo)?.nombre}</b></span>
      {propio && (
        <button type="button" onClick={() => elegir(propio)} className="min-h-11 shrink-0 underline underline-offset-4">Volver al mío</button>
      )}
    </div>
  );
}
