import { useMemo } from "react";
import { Motivos } from "@/components/Consejos";
import AbrirApp from "@/components/AbrirApp";
import Dato from "@/components/Dato";
import { Aviso, Desplegable, Etiqueta, FILAS, Importe, Info } from "@/components/Ui";
import { LINEAS, formaciones, planearCabronada, type Golpe, type Objetivo } from "@/lib/cabron";
import { ESTADOS, fechaHora } from "@/lib/formato";
import type { Alineaciones, Partidos } from "@/lib/inteligencia";
import type { DatosVivos } from "@/lib/ligaViva";
import type { Proyecciones } from "@/lib/robos";

const CORTAS = ["POR", "DEF", "MED", "DEL"];
const lista = new Intl.ListFormat("es");

function FilaGolpe({ g, o, disponible }: { g: Golpe; o: Objetivo; disponible: number | null }) {
  const nombres = lista.format(g.quitar.map((v) => v.jugador.nombre));
  const falta = disponible === null ? 0 : g.precio - disponible;
  const cerrados = g.quitar.filter((v) => v.abre);
  return (
    <li>
      <Desplegable
        resumen={
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="font-medium">Quítale a {nombres}</div>
              {g.tipo === "anula" ? <Etiqueta tono="fuerte">0 puntos</Etiqueta> : <Etiqueta>Jugaría con {g.quedan}</Etiqueta>}
            </div>
            <div className="shrink-0 text-right">
              <div className="font-cifra text-xl font-semibold"><Importe n={g.precio} /></div>
              {falta > 0 && <div className="text-sm text-amber-300">te faltan <Importe n={falta} /></div>}
            </div>
          </div>
        }
      >
        <ul className="space-y-1 text-sm">
          {g.quitar.map((v) => (
            <li key={v.jugador.id} className="flex justify-between gap-3">
              <span className="min-w-0">
                {v.jugador.nombre} <span className="text-neutral-400">· {v.abre ? `se abre el ${fechaHora(v.abre)}` : "ya se puede"}</span>
              </span>
              <span className="shrink-0"><Importe n={v.pagaras} /></span>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-3">
          <Dato titulo="Pagas"><Importe n={g.precio} /></Dato>
          <Dato titulo={g.margen !== null && g.margen >= 0 ? "Ganas al revender" : "Pierdes al revender"}>
            {g.margen === null ? "Sin dato" : <Importe n={Math.abs(g.margen)} />}
          </Dato>
        </div>
        <Motivos>
          <li>
            {g.tipo === "anula"
              ? `Solo podría alinear a ${g.quedan}, y con el once incompleto no suma ningún punto`
              : `Tendría que alinear a alguien lesionado, sancionado o que no suele jugar: contaría con ${g.quedan}`}
          </li>
          <li>Cobra lo que pagas y puede fichar a otro hasta que empiece la jornada</li>
          {cerrados.length > 0 && <li>A {lista.format(cerrados.map((v) => v.jugador.nombre))} aún le pueden subir la cláusula</li>}
          {!!o.blindajes && <li>Le {o.blindajes === 1 ? "queda 1 blindaje" : `quedan ${o.blindajes} blindajes`} esta jornada</li>}
        </Motivos>
        <AbrirApp />
      </Desplegable>
    </li>
  );
}

function TarjetaRival({ o, disponible }: { o: Objetivo; disponible: number | null }) {
  const flojas = new Set(o.golpes.flatMap((g) => g.quitar.map((v) => v.jugador.posicion)));
  const pts = Math.abs(o.ventaja);
  return (
    <section className={FILAS} aria-label={o.equipo.nombre}>
      <div className="space-y-3 p-4">
        <div>
          <h2 className="truncate font-cifra text-xl font-semibold">{o.equipo.nombre}</h2>
          <p className="text-sm text-neutral-400">
            {pts === 0 ? "Empatado contigo" : `${pts} pts por ${o.ventaja > 0 ? "delante" : "detrás"}`}
            {o.porJornada !== null && ` · suma unos ${Math.round(o.porJornada)} por jornada`}
          </p>
        </div>
        <dl className="grid grid-cols-4 gap-2 text-center">
          {LINEAS.map((l, i) => (
            <div key={l} className={`rounded-lg py-1.5 ${flojas.has(l) ? "bg-amber-300/15 text-amber-200" : "bg-neutral-800 text-neutral-200"}`}>
              <dt className="text-xs opacity-80">{CORTAS[i]}</dt>
              <dd className="font-cifra text-lg font-semibold leading-tight">
                {o.juegan[i]}
                {o.tiene[i] > o.juegan[i] && <span className="text-sm font-normal opacity-70"> de {o.tiene[i]}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {o.yaSinOnce && <p className="text-sm text-neutral-300">Ahora mismo no llega a un once completo: si no ficha, no puntúa.</p>}
      </div>
      {o.golpes.length > 0 && (
        <ul className="divide-y divide-neutral-800">
          {o.golpes.map((g) => <FilaGolpe key={g.quitar.map((v) => v.jugador.id).join()} g={g} o={o} disponible={disponible} />)}
        </ul>
      )}
    </section>
  );
}

export default function Cabron({ datos, miEquipo, proy, partidos, alineaciones, ahora, disponible, enNegativo }: {
  datos: DatosVivos; miEquipo: string; proy: Proyecciones | null; partidos: Partidos | null; alineaciones: Alineaciones | null; ahora: number;
  /** null si no se sabe. */
  disponible: number | null;
  enNegativo: boolean;
}) {
  const r = useMemo(() => planearCabronada({ datos, miEquipo, proy, partidos, alineaciones, ahora }), [datos, miEquipo, proy, partidos, alineaciones, ahora]);
  if (!r) return <Aviso>No se sabe cuándo empieza la próxima jornada.</Aviso>;
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-neutral-300">
          {r.cerradas
            ? `Cláusulas cerradas hasta que empiece la jornada, el ${fechaHora(r.jornada)}.`
            : <>Espera al final: cierran el <b className="text-neutral-100">{fechaHora(r.cierre)}</b>. Cuanto más tarde robes, menos tiempo tendrá para fichar a otro.</>}
        </p>
        <Info titulo="Modo Cabrón">
          <p>A quién robar para que un rival no pueda alinear un once completo. Con uno incompleto, LaLiga le anula la jornada: cero puntos.</p>
          <p><b>Jugaría con 10</b>: el once le sale, pero con alguien que ahora está {ESTADOS.injured.toLowerCase()} o {ESTADOS.suspended.toLowerCase()}, o que casi nunca es titular.</p>
          <p>El número de cada línea son los que se espera que jueguen, de todos los que tiene. Primero salen los que van por delante, del más cercano al más lejano.</p>
          <p>Formaciones que cuenta en esta liga: {formaciones(r.mas).map((f) => f.join("\u2011")).join(", ")}. {r.mas && "Las premium valen también con 2 medios o sin delantero, así que cuesta más dejarlo cojo."}</p>
          <p>Un robo solo se paga con saldo, no con deuda.</p>
        </Info>
      </div>
      {enNegativo && <Aviso>Estás en negativo: no puedes robar a nadie hasta volver a cero.</Aviso>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {r.objetivos.map((o) => <TarjetaRival key={o.equipo.id} o={o} disponible={disponible} />)}
      </div>
      {!r.cerradas && r.aSalvo.length > 0 && (
        <p className="text-sm text-neutral-400">Sin punto débil ahora: {lista.format(r.aSalvo.map((e) => e.nombre))}.</p>
      )}
    </div>
  );
}
