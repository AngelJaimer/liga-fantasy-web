import { useMemo, useState } from "react";
import Dato from "@/components/Dato";
import { Aviso, Cambio, Explicacion, Importe, Jugador, Segmentos, motivoSinDato } from "@/components/Ui";
import { colorCambio, fechaHora } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { cuentaAtras, evaluarRobo, margen, margenMaximo, precioDe, textoRestante, type Precio } from "@/lib/robos";

const ETIQUETA: Record<Precio, [string, string]> = {
  chollo: ["Chollo", "bg-emerald-400 text-neutral-950"],
  bueno: ["Buen precio", "bg-emerald-400/15 text-emerald-300"],
};

type Vista = "todos" | "buenos";

/** Todas las cláusulas bloqueadas de la liga, de la que antes se abre a la que más tarda, y cuáles interesan. */
export default function CuentaAtras({ datos, titular }: { datos: DatosVivos; titular: (id: string) => number | null | undefined }) {
  const { ahora, proy, sinProyecciones } = useLiga();
  const [vista, setVista] = useState<Vista>("todos");
  const propio = datos.miEquipo?.id;
  const filas = useMemo(
    () =>
      cuentaAtras(datos, ahora).map((x) => {
        const robo = evaluarRobo(x.jugador, proy, ahora);
        return { ...x, robo, precio: robo && precioDe(robo), tuyo: x.jugador.equipoId === propio };
      }),
    [datos, proy, ahora, propio]
  );
  const duenos = new Map(datos.equipos.map((e) => [e.id, e.nombre]));
  const buenos = filas.filter((f) => f.precio && !f.tuyo);
  const visibles = vista === "buenos" ? buenos : filas;
  return (
    <div className="space-y-4">
      {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones: faltan los buenos precios.</Aviso>}
      <div className="space-y-2 sm:flex sm:items-start sm:justify-between sm:gap-4 sm:space-y-0">
        <Segmentos
          etiqueta="Qué jugadores"
          opciones={[["todos", "Todos", filas.length], ["buenos", "Buen precio", buenos.length]] as const}
          valor={vista}
          onCambio={setVista}
        />
        <Explicacion titulo="Qué es un buen precio">
          <p>
            Se compara lo que costará al abrirse con lo que cobrarías al venderlo a LaLiga en 14 días. Con un 3 % de ganancia o
            más es un buen precio, y con un 10 % o más, un chollo, siempre que en al menos la mitad de los casos parecidos
            alguna oferta llegara a la cláusula. «Goloso» marca a los tuyos que a un rival le saldrían a buen precio.
          </p>
          <p>
            LaLiga ofrece cada día entre un 10 % menos y un 10 % más del valor. El margen cuenta con vender un 5 % por
            encima, que es lo normal, y el potencial, con la oferta máxima.
          </p>
          <p>
            La cláusula sube con el jugador si su valor la supera, y su dueño también puede subirla o blindarlo. Es una
            estimación propia: no sabe de lesiones ni de partidos, ni mira si te llega el saldo.
          </p>
        </Explicacion>
      </div>
      {visibles.length === 0 ? (
        <p className="text-sm text-neutral-400">
          {vista === "buenos" ? "Ahora mismo ningún bloqueado de tus rivales sale a buen precio." : "No hay cláusulas bloqueadas."}
        </p>
      ) : (
        <ul className="divide-y divide-neutral-800 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
          {visibles.map(({ jugador: j, abre, robo, precio, tuyo }) => {
            const gana = robo && margen(robo);
            return (
              <li key={j.id} className={`space-y-2 border-l-2 px-4 py-3 ${precio && !tuyo ? "border-l-emerald-400" : "border-l-transparent"}`}>
                <div className="flex items-center justify-between gap-3">
                  <Jugador nombre={j.nombre} posicion={j.posicion} titular={titular(j.id)}>
                    {tuyo ? <span className="text-neutral-100">Tuyo</span> : (duenos.get(j.equipoId) ?? "—")}
                  </Jugador>
                  <div className="shrink-0 text-right">
                    <div className={`font-cifra text-xl font-semibold tabular-nums ${abre - ahora < 86_400_000 ? "text-amber-300" : ""}`}>
                      {textoRestante(abre - ahora)}
                    </div>
                    <div className="text-xs text-neutral-400">{fechaHora(abre)}</div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Dato titulo="Valor">
                    <Importe n={j.valor} />
                    {robo?.cambioDiario != null && <span className="block"><Cambio n={robo.cambioDiario} /></span>}
                  </Dato>
                  <Dato titulo="Cláusula">
                    <Importe n={j.clausula} />
                    {robo && robo.pagaras > robo.clausula * 1.01 && (
                      <span className="block text-xs leading-5 text-neutral-400">al abrirse, unos <Importe n={robo.pagaras} /></span>
                    )}
                  </Dato>
                  <Dato titulo={tuyo ? "Ganaría un rival" : "Margen 14D"}>
                    <span className={gana == null ? "text-neutral-400" : tuyo ? "" : colorCambio(gana)}><Importe n={gana} /></span>
                    {gana === null && <span className="block text-xs leading-5 text-neutral-400">{motivoSinDato(robo?.tendencia != null)}</span>}
                    {robo && margenMaximo(robo) !== null && (
                      <span className="block text-xs leading-5 text-neutral-400">potencial <Importe n={margenMaximo(robo)} /></span>
                    )}
                    {precio && (
                      <span className="block">
                        <span className={`inline-block whitespace-nowrap rounded px-1.5 text-xs font-semibold leading-5 ${tuyo ? "bg-amber-300/15 text-amber-200" : ETIQUETA[precio][1]}`}>
                          {tuyo ? "Goloso" : ETIQUETA[precio][0]}
                        </span>
                      </span>
                    )}
                  </Dato>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
