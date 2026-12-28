import { useMemo, useState, type ReactNode } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import { AyudaPrecio, EtiquetaPrecio, colorMargen } from "@/components/EtiquetaPrecio";
import FichaJugador from "@/components/FichaJugador";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, BOTON, BOTON_SUAVE, Barra, ENLACE, Filtro, Hoja, Importe, Info, REJILLA, TRAZO, motivoSinDato } from "@/components/Ui";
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

const SIN_FILTROS = { equipoId: "", posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null };

const POSICIONES = [["Portero", "POR"], ["Defensa", "DEF"], ["Centrocampista", "CEN"], ["Delantero", "DEL"]] as const;

/** Los jugadores de otros mánagers, con lo que cuesta su cláusula y si se recupera. */
export default function Robos({ datos, rendimiento, leyenda }: { datos: DatosVivos; rendimiento: (id: string) => Rendimiento | null; leyenda: ReactNode }) {
  const { proy, sinProyecciones, ahora, miEquipo, elegirEquipo } = useLiga();
  const [filtrando, setFiltrando] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Omit<Filtros, "miEquipo">>({ ...SIN_FILTROS, nombre: "", orden: "prob" });
  const [buscando, setBuscando] = useState(false);

  const cambiar = (cambio: Partial<Filtros>) => {
    setLimite(POR_PAGINA);
    setF((a) => ({ ...a, ...cambio }));
  };

  const duenos = useMemo(() => new Map(datos.equipos.map((e) => [e.id, e.nombre])), [datos]);
  // Al cambiar de liga o de equipo, el mánager elegido puede dejar de ser un rival.
  const equipoId = f.equipoId !== miEquipo && duenos.has(f.equipoId) ? f.equipoId : "";
  const robos = useMemo(
    () => buscarRobos(datos, proy, { ...f, miEquipo, equipoId }, ahora),
    [datos, proy, f, miEquipo, equipoId, ahora]
  );
  const cerrarBusqueda = () => {
    setBuscando(false);
    cambiar({ nombre: "" });
  };
  // Los que no se ven encendidos fuera de la hoja.
  const dentro = [equipoId !== "", f.clausulaMax !== null, f.probMin > 0, !!f.abreEnDias].filter(Boolean).length;
  const alguno = dentro > 0 || f.posicion !== "" || f.abreEnDias === 0;

  const cuantos = `${robos.length} ${robos.length === 1 ? "jugador" : "jugadores"}`;

  return (
    <div className="space-y-4">
      <EquipoAjeno datos={datos} miEquipo={miEquipo} elegir={elegirEquipo} />
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Filtros" className="-ml-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pl-4 [scrollbar-width:none]">
            <button type="button" onClick={() => setFiltrando(true)} className="min-h-10 shrink-0 rounded-full border border-neutral-700 px-4 text-sm hover:border-neutral-400">
              Filtros{dentro > 0 && ` · ${dentro}`}
            </button>
            <Filtro activo={f.abreEnDias === 0} onCambio={() => cambiar({ abreEnDias: f.abreEnDias === 0 ? null : 0 })}>Abiertas</Filtro>
            {POSICIONES.map(([id, siglas]) => (
              <Filtro key={id} activo={f.posicion === id} onCambio={() => cambiar({ posicion: f.posicion === id ? "" : id })}>{siglas}</Filtro>
            ))}
          </div>
          <button
            type="button"
            aria-label="Buscar por nombre"
            aria-expanded={buscando}
            onClick={() => (buscando ? cerrarBusqueda() : setBuscando(true))}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-neutral-900 text-neutral-300 hover:text-neutral-50 aria-expanded:bg-neutral-100 aria-expanded:text-neutral-950"
          >
            <svg viewBox="0 0 20 20" aria-hidden className={`size-5 ${TRAZO}`}><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4" /></svg>
          </button>
        </div>
        {buscando && (
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            aria-label="Nombre del jugador"
            placeholder="Nombre del jugador"
            autoComplete="off"
            className={CONTROL}
            value={f.nombre}
            onChange={(e) => cambiar({ nombre: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur(); // cierra el teclado del móvil
              if (e.key === "Escape") cerrarBusqueda();
            }}
          />
        )}
      </div>
      {filtrando && (
        <Hoja titulo="Filtros" alCerrar={() => setFiltrando(false)}>
          <div className="space-y-4 pt-2">
            <Campo titulo="Jugadores de">
              <select className={CONTROL} value={equipoId} onChange={(e) => cambiar({ equipoId: e.target.value })}>
                <option value="">Todos los rivales</option>
                {datos.equipos.filter((e) => e.id !== miEquipo).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </Campo>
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
              Ver {cuantos}
            </button>
          </div>
        </Hoja>
      )}
      {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones.</Aviso>}
      <div className="flex items-center gap-2 text-sm text-neutral-400">
        <p className="mr-auto flex flex-wrap items-center gap-x-2">
          <span>{cuantos}{equipoId && ` de ${duenos.get(equipoId)}`}</span>
          {alguno && <button type="button" onClick={() => cambiar(SIN_FILTROS)} className={ENLACE}>Quitar filtros</button>}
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
      {robos.length === 0 && (
        <p className="py-6 text-center text-neutral-300">
          {f.nombre.trim() ? `Ningún rival tiene a «${f.nombre.trim()}»` : "No hay nadie"}{alguno && " con estos filtros"}.
        </p>
      )}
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
