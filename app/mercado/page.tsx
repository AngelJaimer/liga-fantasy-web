"use client";

import CuentaAtras from "@/components/CuentaAtras";
import EnVenta from "@/components/EnVenta";
import EstadoLiga from "@/components/EstadoLiga";
import { Leyenda } from "@/components/Rendimiento";
import Robos from "@/components/Robos";
import { Aviso, Pestanas } from "@/components/Ui";
import { hace } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import { rendimientoDe } from "@/lib/rendimiento";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { useAlineaciones } from "@/lib/useAlineaciones";
import { usePestana } from "@/lib/usePestana";

/** Las dos formas de fichar y, para la segunda, cuándo se puede. */
const PESTANAS = [["venta", "En venta"], ["robos", "Robos"], ["cuenta", "Cuenta atrás"]] as const;
const IDS = PESTANAS.map(([id]) => id);

export default function MercadoPage() {
  const { datos, ahora } = useLiga();
  const { partidos, alineaciones } = useAlineaciones(ahora);
  const [pestana, setPestana] = usePestana(IDS, "venta");
  const rendimiento = (id: string) => rendimientoDe(id, partidos, alineaciones, ahora);
  const leyenda = <Leyenda leido={alineaciones && hace(ahora - Date.parse(alineaciones.actualizadoEn))} />;
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  return (
    <div className="space-y-4">
      <h1 className="sr-only">Mercado</h1>
      <Pestanas opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
      {pestana === "venta" ? (
        <EnVenta partidos={partidos} rendimiento={rendimiento} leyenda={leyenda} />
      ) : (
        <>
          <EstadoLiga />
          {cerrada && <Aviso>Cláusulas cerradas: vuelven en {textoRestante(cerrada - ahora)}, al empezar la jornada.</Aviso>}
          {datos && (pestana === "robos" ? <Robos datos={datos} rendimiento={rendimiento} leyenda={leyenda} /> : <CuentaAtras datos={datos} rendimiento={rendimiento} leyenda={leyenda} />)}
        </>
      )}
    </div>
  );
}
