import { TARJETA } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";

/** Con el enlace de la liga no se sabe quién mira: se pregunta una vez y lo recuerda el navegador. */
export default function ElegirEquipo() {
  const { datos, elegirYo } = useLiga();
  if (!datos) return null;
  return (
    <section className={`${TARJETA} space-y-3`}>
      <div>
        <h2 className="font-cifra text-2xl font-semibold">¿Cuál es tu equipo?</h2>
        <p className="text-sm text-neutral-400">Puedes cambiarlo en Cuenta.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {datos.equipos.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => elegirYo(e.id)}
            className="min-h-12 truncate rounded-xl bg-neutral-800 px-4 text-left font-medium hover:bg-neutral-700"
          >
            {e.nombre}
          </button>
        ))}
      </div>
    </section>
  );
}
