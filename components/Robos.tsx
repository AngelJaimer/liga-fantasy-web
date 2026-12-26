import { useMemo, useState } from "react";
import Campo, { CONTROL } from "@/components/Campo";
import Dato from "@/components/Dato";
import HistoricoValor from "@/components/HistoricoValor";
import { Aviso, BOTON_SUAVE, Cambio, Explicacion, Importe, Jugador, REJILLA, TARJETA, ValorFuturo, motivoSinDato } from "@/components/Ui";
import { colorCambio, corto, eur } from "@/lib/formato";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import {
  abreEn,
  buscarRobos,
  margen,
  margenMaximo,
  textoRestante,
  type Filtros,
  type Orden,
  type Robo,
} from "@/lib/robos";

const POR_PAGINA = 30;

const prob = (n: number | null) => {
  if (n === null) return "Sin dato";
  if (n >= 1) return "100%";
  const v = Math.round(n * 100);
  return v < 1 ? "<1%" : v > 99 ? ">99%" : `${v}%`;
};

function Detalle({ r }: { r: Robo }) {
  return (
    <div className="space-y-2">
      <HistoricoValor t={r.tendencia} clausula={r.clausula}>
        <Dato titulo="Cláusula exacta">{eur(r.clausula)}</Dato>
        <Dato titulo="Valor exacto">{eur(r.jugador.valor)}</Dato>
        <Dato titulo="Puntos (media)">
          {r.jugador.puntos ?? "—"} ({r.jugador.media?.toFixed(1).replace(".", ",") ?? "—"})
        </Dato>
      </HistoricoValor>
      {r.casos > 0 && r.sobrecoste > 0 && (
        <p className="text-xs text-neutral-500">
          Estimado con {r.casos.toLocaleString("es-ES")} casos de esta temporada con un cambio
          diario parecido.
        </p>
      )}
    </div>
  );
}

function TarjetaRobo({ r, dueno, ahora, titular }: { r: Robo; dueno: string; ahora: number; titular: number | null | undefined }) {
  const [abierto, setAbierto] = useState(false);
  const j = r.jugador;
  const abre = abreEn(j, ahora);
  const m = margen(r);
  return (
    <li className={`${TARJETA} space-y-4`}>
      <div className="flex items-start justify-between gap-3">
        <Jugador nombre={j.nombre} club={j.club} posicion={j.posicion} estado={j.estado} titular={titular}>
          {" "}· {dueno}
        </Jugador>
        <div className="shrink-0 text-right">
          <div className="font-cifra text-2xl font-semibold leading-none tabular-nums">{prob(r.prob14)}</div>
          <div className="mt-1 text-xs text-neutral-400">
            {r.prob14 === null ? motivoSinDato(r.tendencia !== null) : "recuperas en 14 d"}
          </div>
          {r.prob14 !== null && <div className="text-xs text-neutral-400">en 7 d, {prob(r.prob7)}</div>}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Dato titulo="Cláusula">
          <Importe n={r.clausula} />
          <span className="block text-xs text-neutral-400">
            {r.pagaras > r.clausula * 1.01
              ? `al abrirse, unos ${corto(r.pagaras)}`
              : r.sobrecoste > 0.005 ? `${Math.round(r.sobrecoste * 100)}% sobre valor` : "igual que su valor"}
          </span>
        </Dato>
        <Dato titulo="Valor hoy">
          <Importe n={j.valor} />
          <span className="block"><Cambio n={r.cambioDiario} /></span>
        </Dato>
        <Dato titulo="En 14 días">
          <ValorFuturo p={r.proyeccion} />
        </Dato>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-3 text-sm">
        <div>
          <span className={abre ? "text-amber-300" : "text-emerald-400"}>
            {abre ? `Se abre en ${textoRestante(abre - ahora)}` : "Cláusula abierta"}
          </span>
          {m !== null && (
            <span className="block text-neutral-400">
              Margen potencial 14D: <span className={colorCambio(margenMaximo(r))}>{corto(margenMaximo(r))}</span>
              <span className="block text-xs leading-5">Con una venta normal: <span className={colorCambio(m)}>{corto(m)}</span></span>
            </span>
          )}
        </div>
        <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)} className={BOTON_SUAVE}>
          {abierto ? "Cerrar" : "Detalle"}
        </button>
      </div>
      {abierto && <Detalle r={r} />}
    </li>
  );
}

const SIN_FILTROS = { posicion: "", clausulaMax: null, probMin: 0, abreEnDias: null };

/** Los jugadores de otros mánagers, con lo que cuesta su cláusula y si se recupera. */
export default function Robos({ datos, titular }: { datos: DatosVivos; titular: (id: string) => number | null | undefined }) {
  const { proy, sinProyecciones, ahora, miEquipo, elegirEquipo } = useLiga();
  const [filtrando, setFiltrando] = useState(false);
  const [limite, setLimite] = useState(POR_PAGINA);
  const [f, setF] = useState<Omit<Filtros, "miEquipo">>({
    ...SIN_FILTROS,
    orden: "prob",
  });

  const cambiar = (cambio: Partial<Filtros>) => {
    setLimite(POR_PAGINA);
    setF((a) => ({ ...a, ...cambio }));
  };

  const duenos = useMemo(() => new Map(datos.equipos.map((e) => [e.id, e.nombre])), [datos]);
  const robos = useMemo(
    () => buscarRobos(datos, proy, { ...f, miEquipo }, ahora),
    [datos, proy, f, miEquipo, ahora]
  );

  const activos = [f.posicion, f.clausulaMax, f.probMin, f.abreEnDias].filter((x) => x !== "" && x !== null && x !== 0).length
    + (f.abreEnDias === 0 ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Campo titulo="Para el equipo">
          <select className={CONTROL} value={miEquipo} onChange={(e) => elegirEquipo(e.target.value)}>
            <option value="">Elige el tuyo</option>
            {datos.equipos.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </Campo>
        <Campo titulo="Ordenar por">
          <select className={CONTROL} value={f.orden} onChange={(e) => cambiar({ orden: e.target.value as Orden })}>
            <option value="prob">Recuperar en 14 d</option>
            <option value="margen">Margen potencial 14D</option>
            <option value="sobrecoste">Cláusula vs. valor</option>
            <option value="clausula">Más baratos</option>
          </select>
        </Campo>
        <button
          type="button"
          aria-expanded={filtrando}
          onClick={() => setFiltrando(!filtrando)}
          className={`${BOTON_SUAVE} col-span-2 md:hidden`}
        >
          {filtrando ? "Ocultar filtros" : "Filtros"}{activos > 0 && ` (${activos})`}
        </button>
        <div className={`${filtrando ? "grid" : "hidden"} col-span-2 grid-cols-2 gap-3 md:contents`}>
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
          <Campo titulo="Posición">
            <select className={CONTROL} value={f.posicion} onChange={(e) => cambiar({ posicion: e.target.value })}>
              <option value="">Todas</option>
              {["Portero", "Defensa", "Centrocampista", "Delantero"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Campo>
          <Campo titulo="Recuperar en 14 d">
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
        </div>
      </div>
      {sinProyecciones && <Aviso>No se pudieron cargar las proyecciones.</Aviso>}
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-neutral-400">
        <p>
          {robos.length} jugadores
          {activos > 0 && (
            <button type="button" onClick={() => cambiar(SIN_FILTROS)} className="ml-2 py-1 text-neutral-100 underline underline-offset-4">
              Quitar filtros
            </button>
          )}
        </p>
        <Explicacion>
          <p>
            LaLiga ofrece cada día entre un 10 % menos y un 10 % más del valor por quien pones a la venta.
            Recuperar es que alguna de esas ofertas llegue a lo que pagas de cláusula en los 14 días que dura
            el bloqueo, o en 7.
          </p>
          <p>
            El margen potencial es el valor esperado en 14 días más un 10 %, la oferta máxima de LaLiga, menos
            lo que pagas. Esa oferta sale pocas veces: una venta normal es un 5 % por encima del valor, lo habitual
            si esperas a una buena oferta.
          </p>
          <p>
            Son estimaciones propias, según lo que hicieron esta temporada los jugadores con un cambio diario
            parecido. No tienen en cuenta lesiones ni partidos.
          </p>
          <p>
            Con los que valen menos de 1 M€ y con los entrenadores acierta menos. Sale «sin dato» si acaba de entrar en
            el juego y aún no tiene histórico.
          </p>
        </Explicacion>
      </div>
      <ul className={REJILLA}>
        {robos.slice(0, limite).map((r) => (
          <TarjetaRobo key={r.jugador.id} r={r} ahora={ahora} titular={titular(r.jugador.id)} dueno={duenos.get(r.jugador.equipoId) ?? "—"} />
        ))}
      </ul>
      {robos.length > limite && (
        <button type="button" onClick={() => setLimite(limite + POR_PAGINA)} className={`${BOTON_SUAVE} w-full`}>
          Ver más
        </button>
      )}
    </div>
  );
}
