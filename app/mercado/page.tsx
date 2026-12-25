"use client";

import { useState } from "react";
import CuentaAtras from "@/components/CuentaAtras";
import EnVenta from "@/components/EnVenta";
import EstadoLiga from "@/components/EstadoLiga";
import Robos from "@/components/Robos";
import { Aviso, Segmentos, Titulo } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { usePestana } from "@/lib/usePestana";

/** Las dos formas de fichar y, para la segunda, cuándo se puede. */
const PESTANAS = [["venta", "En venta"], ["robos", "Robos"], ["cuenta", "Cuenta atrás"]] as const;
const IDS = PESTANAS.map(([id]) => id);

export default function MercadoPage() {
  const { datos, ahora } = useLiga();
  const [pestana, setPestana] = usePestana(IDS, "venta");
  const [leido, setLeido] = useState<string>();
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  return (
    <div className="space-y-5">
      <Titulo actualizado={pestana === "venta" ? leido : datos?.actualizadoEn} ahora={ahora}>Mercado</Titulo>
      <Segmentos opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
      {pestana === "venta" ? (
        <EnVenta alLeer={setLeido} />
      ) : (
        <>
          <EstadoLiga />
          {cerrada && (
            <Aviso>
              No se pueden pagar cláusulas hasta que empiece la jornada: faltan {textoRestante(cerrada - ahora)}.
            </Aviso>
          )}
          {datos && (pestana === "robos" ? <Robos datos={datos} /> : <CuentaAtras datos={datos} />)}
        </>
      )}
    </div>
  );
}
