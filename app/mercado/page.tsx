"use client";

import { useState } from "react";
import CuentaAtras from "@/components/CuentaAtras";
import EnVenta from "@/components/EnVenta";
import EstadoLiga from "@/components/EstadoLiga";
import Robos from "@/components/Robos";
import { Aviso, Segmentos, Titulo } from "@/components/Ui";
import { hace } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { useAlineaciones } from "@/lib/useAlineaciones";
import { usePestana } from "@/lib/usePestana";

/** Las dos formas de fichar y, para la segunda, cuándo se puede. */
const PESTANAS = [["venta", "En venta"], ["robos", "Robos"], ["cuenta", "Cuenta atrás"]] as const;
const IDS = PESTANAS.map(([id]) => id);

export default function MercadoPage() {
  const { datos, proy, ahora } = useLiga();
  const { alineaciones, sinOnces } = useAlineaciones(ahora);
  const [pestana, setPestana] = usePestana(IDS, "venta");
  const [leido, setLeido] = useState<string>();
  // Los entrenadores no juegan, y mientras no se lean las alineaciones no se enseña nada.
  const titular = (id: string) =>
    alineaciones && !proy?.jugadores[id]?.entrenador ? (alineaciones.jugadores[id] ?? null) : undefined;
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  return (
    <div className="space-y-5">
      <Titulo actualizado={pestana === "venta" ? leido : datos?.actualizadoEn} ahora={ahora}>Mercado</Titulo>
      <Segmentos opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
      {pestana === "venta" ? (
        <EnVenta alLeer={setLeido} titular={titular} />
      ) : (
        <>
          <EstadoLiga />
          {cerrada && (
            <Aviso>
              No se pueden pagar cláusulas hasta que empiece la jornada: faltan {textoRestante(cerrada - ahora)}.
            </Aviso>
          )}
          {datos && (pestana === "robos" ? <Robos datos={datos} titular={titular} /> : <CuentaAtras datos={datos} titular={titular} />)}
        </>
      )}
      {(alineaciones || sinOnces) && (
        <p className="text-xs text-neutral-400">
          {alineaciones
            ? `Titular: probabilidad de salir de inicio en su próximo partido, según las alineaciones probables de FútbolFantasy, leídas ${hace(ahora - Date.parse(alineaciones.actualizadoEn))}.`
            : "Ahora mismo no se pudieron leer las alineaciones probables: falta el % de titular."}
        </p>
      )}
    </div>
  );
}
