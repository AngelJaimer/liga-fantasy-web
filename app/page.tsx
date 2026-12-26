"use client";

import Clasificacion from "@/components/Clasificacion";
import EstadoLiga from "@/components/EstadoLiga";
import Premios from "@/components/Premios";
import { Pestanas } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { usePestana } from "@/lib/usePestana";

const IDS = ["premios", "tabla"] as const;

export default function MiLigaPage() {
  const { datos, conPremios, clave, error } = useLiga();
  const [pestana, setPestana] = usePestana(IDS, "premios");
  // Los premios se ven sin clave, cuando de la liga aún no hay nada.
  const publica = pestana === "premios" && conPremios;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Mi liga</h1>
      <Pestanas
        opciones={[["premios", conPremios === false ? "Jornadas" : "Premios"], ["tabla", "Clasificación"]] as const}
        valor={pestana}
        onCambio={setPestana}
        etiqueta="Vista"
      />
      {(!publica || (clave && error)) && <EstadoLiga />}
      {pestana === "premios" && conPremios !== null && <Premios />}
      {pestana === "tabla" && datos && <Clasificacion datos={datos} />}
    </div>
  );
}
