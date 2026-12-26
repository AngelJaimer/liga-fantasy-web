import { useMemo, useState, type ReactNode } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import { AyudaPrecio, EtiquetaPrecio, colorMargen } from "@/components/EtiquetaPrecio";
import FichaJugador from "@/components/FichaJugador";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, BOTON, BOTON_SUAVE, Barra, ENLACE, Filtro, Hoja, Importe, Info, REJILLA, motivoSinDato } from "@/components/Ui";
import VerComo, { EquipoAjeno } from "@/components/VerComo";
import { eur } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import type { Rendimiento } from "@/lib/rendimiento";
import { abreEn, buscarRobos, margen, margenMaximo, precioDe, textoRestante, type Filtros, type Orden, type Robo } from "@/lib/robos";

const POR_PAGINA = 20;

const prob = (n: number | null) => {
  if (n === null) return "Sin dato";
  if (n >= 1) return "100%";
  const v = Math.round(n * 100);
  return v < 1 ? "<1%" : v > 99 ? ">99%" : `${v}%`;
};

function TarjetaRobo({ r, dueno, ahora, rendimiento }: { r: Robo; dueno: string; ahora: number; rendimiento: Rendimiento | null }) {
  const j = r.jugador;
  const abre = abreEn(j, ahora);
  const maximo = margenMaximo(r);
  return (
    <FichaJugador
      jugador={j}
      duenoTexto={dueno}
      junto={<EtiquetaPrecio precio={precioDe(r)} />}
      rendimiento={rendimiento}
      cifra={
        maximo === null
          ? { valor: "Sin dato", pie: motivoSinDato(r.tendencia !== null), color: "text-neutral-400" }
          : { valor: <Importe n={maximo} signo />, pie: "potencial en 14D", color: colorMargen(r) }
      }
      primero={
        <Dato titulo="Cláusula">
          <Importe n={r.clausula} />
          <span className={`block whitespace-nowrap text-xs leading-5 ${abre ? "text-amber-300" : "text-emerald-400"}`}>{abre ? `en ${textoRestante(abre - ahora)}` : "abierta"}</span>
          {r.pagaras > r.clausula * 1.01 && <span className="block text-xs leading-5 text-neutral-400">subirá a <Importe n={r.pagaras} /></span>}
        </Dato>
      }
      valor={{ hoy: j.valor, cambio: r.cambioDiario, tendencia: r.tendencia }}
      tercero={
        <Dato titulo="Recuperas">
          {prob(r.prob14)}
          {r.prob14 !== null && <span className="flex h-5 items-center"><span className="w-full"><Barra n={r.prob14} /></span></span>}
        </Dato>
      }
      detalle={() => (
        <HistoricoValor t={r.tendencia} clausula={r.clausula} proyeccion={r.proyeccion}>
          <Dato titulo="Margen con venta normal"><Importe n={margen(r)} signo /></Dato>
          <Dato titulo="Recuperas en 7 días">{prob(r.prob7)}</Dato>
          <Dato titulo="Cláusula exacta">{eur(r.clausula)}</Dato>
          <Dato titulo="Valor exacto">{eur(j.valor)}</Dato>
        </HistoricoValor>
      )}
    />
  );
}

const SIN_FILTROS = { posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null };

const POSICIONES = [["Portero", "POR"], ["Defensa", "DEF"], ["Centrocampista", "CEN"], ["Delantero", "DEL"]] as const;

/** Los jugadores de otros mánagers, con lo que cuesta su cláusula y si se recupera. */
export default function Robos({ datos, rendimiento, leyenda }: { datos: DatosVivos; rendimiento: (id: string) => Rendimiento | null; leyenda: ReactNode }) {
  const { proy, sinProyecciones, ahora, miEquipo, elegirEquipo } = useLiga();
  const [filtrando, setFiltrando] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Omit<Filtros, "miEquipo">>({ ...SIN_FILTROS, orden: "prob" });

  const cambiar = (cambio: Partial<Filtros>) => {
    setLimite(POR_PAGINA);
    setF((a) => ({ ...a, ...cambio }));
  };

  const duenos = useMemo(() => new Map(datos.equipos.map((e) => [e.id, e.nombre])), [datos]);
  const robos = useMemo(
    () => buscarRobos(datos, proy, { ...f, miEquipo }, ahora),
    [datos, proy, f, miEquipo, ahora]
  );
  // Los que no se ven encendidos fuera de la hoja.
  const dentro = [f.clausulaMax !== null, f.probMin > 0, !!f.abreEnDias].filter(Boolean).length;
  const alguno = dentro > 0 || f.posicion !== "" || f.abreEnDias === 0;

  return (
    <div className="space-y-4">
      <EquipoAjeno datos={datos} miEquipo={miEquipo} elegir={elegirEquipo} />
      <div role="group" aria-label="Filtros" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        <button type="button" onClick={() => setFiltrando(true)} className="min-h-10 shrink-0 rounded-full border border-neutral-700 px-4 text-sm hover:border-neutral-400">
          Filtros{dentro > 0 && ` · ${dentro}`}
        </button>
        <Filtro activo={f.abreEnDias === 0} onCambio={() => cambiar({ abreEnDias: f.abreEnDias === 0 ? null : 0 })}>Abiertas</Filtro>
        {POSICIONES.map(([id, siglas]) => (
          <Filtro key={id} activo={f.posicion === id} onCambio={() => cambiar({ posicion: f.posicion === id ? "" : id })}>{siglas}</Filtro>
        ))}
      </div>
      {filtrando && (
        <Hoja titulo="Filtros" alCerrar={() => setFiltrando(false)}>
          <div className="space-y-4 pt-2">
            <Campo titulo="Cláusula máxima (M€)">
              <input
                className={CONTROL}
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="Sin límite"
                value={f.clausulaMax === null ? "" : f.clausulaMax / 1e6}
                onChange={(e) => cambiar({ clausulaMax: e.target.value ? Number(e.target.value) * 1e6 : null })}
              />
            </Campo>
            <Campo titulo="Probabilidad de recuperar en 14 días">
              <select className={CONTROL} value={f.probMin} onChange={(e) => cambiar({ probMin: Number(e.target.value) })}>
                <option value={0}>Cualquiera</option>
                <option value={0.25}>25% o más</option>
                <option value={0.5}>50% o más</option>
                <option value={0.75}>75% o más</option>
              </select>
            </Campo>
            <Campo titulo="Cláusula abierta">
              <select
                className={CONTROL}
                value={f.abreEnDias ?? ""}
                onChange={(e) => cambiar({ abreEnDias: e.target.value === "" ? null : Number(e.target.value) })}
              >
                <option value="">Da igual</option>
                <option value={0}>Ya</option>
                <option value={1}>En 24 horas</option>
                <option value={7}>En 7 días</option>
              </select>
            </Campo>
            <VerComo datos={datos} miEquipo={miEquipo} elegir={elegirEquipo} />
            <button type="button" onClick={(e) => e.currentTarget.closest("dialog")?.close()} className={`${BOTON} w-full`}>
              Ver {robos.length} jugadores
            </button>
          </div>
        </Hoja>
      )}
      {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones.</Aviso>}
      <div className="flex items-center gap-2 text-sm text-neutral-400">
        <p className="mr-auto">
          {robos.length} jugadores
          {alguno && <button type="button" onClick={() => cambiar(SIN_FILTROS)} className={`ml-2 ${ENLACE}`}>Quitar filtros</button>}
        </p>
        <select
          aria-label="Ordenar por"
          className="min-h-10 rounded-lg bg-transparent text-right text-neutral-100"
          value={f.orden}
          onChange={(e) => cambiar({ orden: e.target.value as Orden })}
        >
          <option value="prob">Más seguros</option>
          <option value="margen">Más margen</option>
          <option value="sobrecoste">Mejor precio</option>
          <option value="clausula">Más baratos</option>
        </select>
        <Info titulo="Cómo leer los robos">
          <p>
            LaLiga ofrece cada día entre un 10 % menos y un 10 % más del valor por quien pones a la venta.
          </p>
          <p>
            <b>Margen potencial 14D:</b> lo que ganarías si en 14 días vendes con la mejor oferta posible.{" "}
            <span className="text-emerald-400">Verde</span> si ganas también con una venta normal (un 5 % sobre el valor),{" "}
            <span className="text-amber-300">ámbar</span> si solo ganas con una oferta muy buena y{" "}
            <span className="text-red-400">rojo</span> si pierdes de todas formas.
          </p>
          <p><b>Recuperas:</b> probabilidad de que alguna oferta llegue a lo que pagas en los 14 días de bloqueo.</p>
          <AyudaPrecio />
          <p>Son estimaciones propias: no saben de lesiones, y por debajo de 1 M€ o con entrenadores aciertan menos.</p>
          {leyenda}
        </Info>
      </div>
      <ul className={REJILLA}>
        {robos.slice(0, limite).map((r) => (
          <TarjetaRobo key={r.jugador.id} r={r} ahora={ahora} rendimiento={rendimiento(r.jugador.id)} dueno={duenos.get(r.jugador.equipoId) ?? "—"} />
        ))}
      </ul>
      {robos.length > limite && (
        <button type="button" onClick={() => setLimite(limite + POR_PAGINA)} className={`${BOTON_SUAVE} w-full`}>Ver más</button>
      )}
    </div>
  );
}
