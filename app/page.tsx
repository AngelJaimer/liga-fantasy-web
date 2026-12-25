"use client";

import { useState } from "react";
import Clasificacion from "@/components/Clasificacion";
import EstadoLiga from "@/components/EstadoLiga";
import Premios from "@/components/Premios";
import { Segmentos, Titulo } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { usePestana } from "@/lib/usePestana";

const IDS = ["premios", "tabla"] as const;

export default function MiLigaPage() {
  const { datos, ahora, conPremios, clave, error } = useLiga();
  const [pestana, setPestana] = usePestana(IDS, "premios");
  // Los premios se ven sin clave, cuando de la liga aún no hay nada.
  const [leidos, setLeidos] = useState<string>();
  const publica = pestana === "premios" && conPremios;
  return (
    <div className="space-y-5">
      <Titulo actualizado={datos?.actualizadoEn ?? leidos} ahora={ahora}>Mi liga</Titulo>
      <Segmentos
        opciones={[["premios", conPremios === false ? "Jornadas" : "Premios"], ["tabla", "Clasificación"]] as const}
        valor={pestana}
        onCambio={setPestana}
        etiqueta="Vista"
      />
      {(!publica || (clave && error)) && <EstadoLiga />}
      {pestana === "premios" && conPremios !== null && <Premios alLeer={setLeidos} />}
      {pestana === "tabla" && datos && <Clasificacion datos={datos} />}
    </div>
  );
}
