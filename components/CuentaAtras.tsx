import { useMemo, useState, type ReactNode } from "react";
import Dato from "@/components/Dato";
import { AyudaPrecio, EtiquetaPrecio, colorMargen } from "@/components/EtiquetaPrecio";
import FichaJugador from "@/components/FichaJugador";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, Importe, Info, REJILLA, Segmentos, motivoSinDato, useVerMas } from "@/components/Ui";
import { eur } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import type { Rendimiento } from "@/lib/rendimiento";
import { cuentaAtras, evaluarRobo, margen, margenMaximo, precioDe, textoRestante } from "@/lib/robos";

type Vista = "todos" | "buenos" | "mios";
const POR_PAGINA = 20;

const hora = (ms: number) => new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const clave = (ms: number) => new Date(ms).toDateString();
/** "Hoy", "Mañana" o "dom, 27 dic". */
function nombreDia(ms: number, ahora: number): string {
  if (clave(ms) === clave(ahora)) return "Hoy";
  const manana = new Date(ahora);
  manana.setDate(manana.getDate() + 1);
  return clave(ms) === clave(manana.getTime())
    ? "Mañana"
    : new Date(ms).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" });
}

/** Todas las cláusulas bloqueadas de la liga, por el día en que se abren, y cuáles interesan. */
export default function CuentaAtras({ datos, rendimiento, leyenda }: { datos: DatosVivos; rendimiento: (id: string) => Rendimiento | null; leyenda: ReactNode }) {
  const { ahora, proy, sinProyecciones } = useLiga();
  const [vista, setVista] = useState<Vista>("todos");
  const [limite, verMas] = useVerMas(POR_PAGINA);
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
  const de: Record<Vista, typeof filas> = { todos: filas, buenos: filas.filter((f) => f.precio && !f.tuyo), mios: filas.filter((f) => f.tuyo) };
  const visibles = de[vista].slice(0, limite);
  // Van en orden: un día nuevo empieza cuando cambia la fecha.
  const dias: [string, typeof filas][] = [];
  for (const f of visibles) {
    const dia = clave(f.abre);
    if (dias.at(-1)?.[0] !== dia) dias.push([dia, []]);
    dias.at(-1)![1].push(f);
  }
  return (
    <div className="space-y-4">
      {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones: faltan los buenos precios.</Aviso>}
      <div className="flex items-center justify-between gap-2">
        <Segmentos
          etiqueta="Qué jugadores"
          opciones={[
            ["todos", "Todos", filas.length], ["buenos", "Buen precio", de.buenos.length],
            ...(propio ? [["mios", "Míos", de.mios.length] as const] : []),
          ]}
          valor={vista}
          onCambio={setVista}
        />
        <Info titulo="Cuándo se abre y si compensa">
          <p>
            Compara lo que costará la cláusula al abrirse con lo que cobrarías por él a los 14 días. El margen potencial cuenta con
            la mejor oferta de LaLiga; en <span className="text-amber-300">ámbar</span>, solo ganas con ella.
          </p>
          <AyudaPrecio />
          <p><EtiquetaPrecio precio="bueno" tuyo /> es tuyo, y a un rival le saldría a cuenta.</p>
          <p>Su dueño puede subir la cláusula o blindarlo antes. No mira si te llega el saldo.</p>
          {leyenda}
        </Info>
      </div>
      {visibles.length === 0 && (
        <p className="text-sm text-neutral-400">
          {vista === "buenos" ? "Ahora no hay ningún bloqueado a buen precio." : "No hay cláusulas bloqueadas."}
        </p>
      )}
      {dias.map(([dia, delDia]) => (
        <section key={dia} className="space-y-2">
          <h2 className="font-cifra text-xl font-semibold first-letter:uppercase">{nombreDia(delDia[0].abre, ahora)}</h2>
          <ul className={REJILLA}>
            {delDia.map(({ jugador: j, abre, robo, precio, tuyo }) => {
              const maximo = robo && margenMaximo(robo);
              return (
                <FichaJugador
                  key={j.id}
                  jugador={j}
                  duenoTexto={tuyo ? <span className="text-neutral-100">tuyo</span> : (duenos.get(j.equipoId) ?? "—")}
                  junto={<EtiquetaPrecio precio={precio} tuyo={tuyo} />}
                  rendimiento={rendimiento(j.id)}
                  cifra={{ valor: textoRestante(abre - ahora), pie: `a las ${hora(abre)}`, color: abre - ahora < 86_400_000 ? "text-amber-300" : "" }}
                  primero={
                    <Dato titulo="Cláusula">
                      <Importe n={j.clausula} />
                      {robo && robo.pagaras > robo.clausula * 1.01 && <span className="block text-xs leading-5 text-neutral-400">subirá a <Importe n={robo.pagaras} /></span>}
                    </Dato>
                  }
                  valor={{ hoy: j.valor, cambio: robo?.cambioDiario ?? null, tendencia: robo?.tendencia ?? null }}
                  tercero={
                    <Dato titulo="Margen 14D">
                      {maximo == null || !robo ? (
                        <span className="text-sm text-neutral-400">{motivoSinDato(robo?.tendencia != null)}</span>
                      ) : (
                        <span className={tuyo ? "" : colorMargen(robo)}><Importe n={maximo} signo /></span>
                      )}
                    </Dato>
                  }
                  detalle={() => (
                    <HistoricoValor t={robo?.tendencia ?? null} clausula={j.clausula ?? undefined} proyeccion={robo?.proyeccion ?? null}>
                      <Dato titulo="Margen con venta normal"><Importe n={robo && margen(robo)} signo /></Dato>
                      <Dato titulo="Cláusula exacta">{eur(j.clausula)}</Dato>
                    </HistoricoValor>
                  )}
                />
              );
            })}
          </ul>
        </section>
      ))}
      {verMas(de[vista].length)}
    </div>
  );
}
