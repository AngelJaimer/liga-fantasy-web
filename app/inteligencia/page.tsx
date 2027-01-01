"use client";

import { useMemo } from "react";
import Alineacion from "@/components/Alineacion";
import Bloqueado from "@/components/Bloqueado";
import Cabron from "@/components/Cabron";
import { FilaDesbloqueo, FilaPlan, FilasConsejo, Seccion } from "@/components/Consejos";
import EstadoLiga from "@/components/EstadoLiga";
import EstiloRiesgo from "@/components/EstiloRiesgo";
import MiDinero from "@/components/MiDinero";
import PerfilesRivales from "@/components/PerfilesRivales";
import { Leyenda } from "@/components/Rendimiento";
import SaldosRivales from "@/components/SaldosRivales";
import { Aviso, Info, Pestanas } from "@/components/Ui";
import VerComo, { EquipoAjeno } from "@/components/VerComo";
import { useLiga } from "@/lib/LigaProvider";
import { ESTILOS, type Modo } from "@/lib/estilos";
import { hace } from "@/lib/formato";
import { analizar, millones } from "@/lib/inteligencia";
import { margenDeuda } from "@/lib/pagadores";
import { rendimientoDe } from "@/lib/rendimiento";
import { textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { useAlineaciones } from "@/lib/useAlineaciones";
import { useGuardado } from "@/lib/useGuardado";
import { usePestana } from "@/lib/usePestana";

const MODOS: Modo[] = [...(Object.keys(ESTILOS) as (keyof typeof ESTILOS)[]), "cabron"];
const PESTANAS = [["hacer", "Qué hacer"], ["alineacion", "Alineación"], ["rivales", "Rivales"], ["saldos", "Saldos"]] as const;
const IDS = PESTANAS.map(([id]) => id);

/** Por urgencia: primero lo que puedes perder. */
const SECCIONES = [
  {
    id: "blindar", corto: "blindajes", titulo: "Blinda", icono: "escudo", urgente: true,
    ayuda: "Los que más perderías si te los quitan en las próximas 24 horas. Blindar es gratis y vale también en negativo, pero solo desde que acaban sus 14 días de bloqueo.",
  },
  {
    id: "clausulas", corto: "cláusulas", titulo: "Sube la cláusula", icono: "candado", urgente: true,
    ayuda: "Tuyos con la cláusula abierta, o que se abre en 24 horas, que a un rival le saldrían rentables y podría pagar. También los que van a bajar y conviene fijar por 1 €.",
  },
  {
    id: "vender", corto: "ventas", titulo: "Vende", icono: "vender", urgente: false,
    ayuda: "Tuyos que pierden valor, rinden mal o ya no juegan en LaLiga, y las ofertas que conviene aceptar o esperar.",
  },
  {
    id: "asegurados", corto: "puntos ya hechos", titulo: "Puntos ya hechos", icono: "check", urgente: false,
    ayuda: "Ya jugaron, por adelantado, su partido de una jornada futura y puntuaron bien. Esos puntos cuentan para quien los tenga alineados esa jornada. Aquí están los que te puedes permitir.",
  },
  {
    id: "pujar", corto: "pujas", titulo: "Puja", icono: "pujar", urgente: false,
    ayuda: "Los vende LaLiga, te los puedes permitir y se espera que suban. La puja máxima depende de tu estilo: Prudente cuenta con vender antes de su partido, Equilibrado en 7 días y Agresivo en 14 (con deuda, antes de la jornada).",
  },
  {
    id: "robar", corto: "robos", titulo: "Roba", icono: "robar", urgente: false,
    ayuda: "Los vende otro mánager, tienen la cláusula abierta y en 7 días se espera que valgan más de lo que pagas.",
  },
  {
    id: "fichar", corto: "fichajes", titulo: "Mejora tu once", icono: "estrella", urgente: false,
    ayuda: "Rendirían más que los tuyos en el próximo partido y te los puedes permitir, por mercado o por cláusula.",
  },
  {
    id: "bajas", corto: "bajas", titulo: "Bajas y dudas", icono: "cruz", urgente: true,
    ayuda: "Lesionados, sancionados y dudas de tu equipo. Revisa la alineación antes de la jornada.",
  },
] as const;

export default function InteligenciaPage() {
  const liga = useLiga();
  const { datos, proy, sinProyecciones, ahora, miEquipo, invitado } = liga;
  const propio = datos?.miEquipo?.id ?? "";
  const [pestana, setPestana] = usePestana(IDS, "hacer");
  const [modo, setModo] = useGuardado("liga-fantasy-estilo", MODOS, "equilibrado");
  const estilo = modo === "cabron" ? "equilibrado" : modo;
  const { partidos, sinPartidos, onces, sinOnces, alineaciones } = useAlineaciones(ahora);

  // El saldo solo se conoce para el equipo de la cuenta conectada.
  const disponible = propio === miEquipo ? (datos?.miEquipo?.disponible ?? null) : null;
  const deudaMaxima = margenDeuda(datos?.equipos.find((e) => e.id === miEquipo)?.valor) ?? 0;
  const ideas = useMemo(
    () =>
      datos && miEquipo
        ? analizar(datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima, alineaciones, estilo)
        : null,
    [datos, miEquipo, disponible, proy, partidos, ahora, deudaMaxima, alineaciones, estilo]
  );
  const cerrada = datos ? ventanaCerradaHasta(datos.semana, ahora) : null;
  const enNegativo = propio === miEquipo && (datos?.miEquipo?.saldo ?? 0) < 0;
  const avisos = [
    // Con el valor del equipo ya lo dice la línea del dinero.
    enNegativo && !deudaMaxima && "Estás en negativo: si sigues así al empezar la jornada, no puntúas.",
    enNegativo && !!ideas?.sinBlindaje.length &&
      `Te faltan blindajes para ${ideas.sinBlindaje.slice(0, 3).join(", ")}${ideas.sinBlindaje.length > 3 ? ` y ${ideas.sinBlindaje.length - 3} más` : ""}: vuelve a cero antes de que se ${ideas.sinBlindaje.length > 1 ? "abran" : "abra"} y podrás subir la cláusula.`,
    cerrada && `Cláusulas cerradas: vuelven en ${textoRestante(cerrada - ahora)}, al empezar la jornada.`,
    // Quien entra con el enlace ya lo lee donde puede escribirlo.
    datos && miEquipo && disponible === null && !(invitado && miEquipo === propio) && "No se sabe su saldo: puede que no le llegue para todo.",
    datos && !datos.mercado && "No se pudo leer el mercado: faltan las pujas y las ventas.",
    sinProyecciones && "No se pudieron cargar las proyecciones de valor.",
    sinPartidos && "No se pudieron cargar los partidos ni el rendimiento.",
  ].filter((t): t is string => !!t);

  const hayAlgo = (x: (typeof SECCIONES)[number]) => !!ideas && (ideas[x.id].length > 0 || (x.id === "pujar" && ideas.sinDinero.length > 0));
  const conIdeas = SECCIONES.filter(hayAlgo);
  const sinIdeas = ideas ? SECCIONES.filter((x) => !hayAlgo(x)) : [];
  const pujado = disponible === null ? 0 : (datos?.miEquipo?.saldo ?? 0) - disponible;

  const historico = (id: string) => ({
    t: proy?.jugadores[id] ?? null,
    clausula: datos?.jugadores.find((j) => j.id === id)?.clausula ?? undefined,
  });
  const rendimiento = (id: string) => rendimientoDe(id, partidos, alineaciones, ahora);
  const esMio = miEquipo === propio;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Liga Intelligence, beta</h1>
      <Pestanas opciones={PESTANAS} valor={pestana} onCambio={setPestana} etiqueta="Vista" />
      <EstadoLiga />

      {/* Los saldos son siempre los que ve tu equipo: no dependen del que se elija para mirar. */}
      {datos && pestana !== "saldos" && (!invitado || propio) && <EquipoAjeno datos={datos} miEquipo={miEquipo} elegir={liga.elegirEquipo} />}
      {datos && pestana === "saldos" && <SaldosRivales datos={datos} miEquipo={propio} ahora={ahora} />}
      {datos && pestana === "rivales" && liga.clave && (
        <PerfilesRivales key={liga.ligaId} datos={datos} clave={liga.clave} ligaId={liga.ligaId ?? ""} partidos={partidos} miEquipo={miEquipo} ahora={ahora} />
      )}

      {datos && pestana === "alineacion" && miEquipo && liga.clave && (
        <Alineacion
          key={miEquipo} datos={datos} miEquipo={miEquipo} partidos={partidos} onces={onces} sinPartidos={sinPartidos} sinOnces={sinOnces}
          enNegativo={enNegativo} rendimiento={rendimiento} clave={liga.clave} ligaId={liga.ligaId ?? ""} ahora={ahora}
        />
      )}

      {datos && pestana === "hacer" && (
        <>
          {esMio && <MiDinero datos={datos} pedirSaldo />}
          {ideas && <EstiloRiesgo modo={modo} onCambio={setModo} balance={ideas.balance} />}
          {modo !== "cabron" && avisos.map((t) => <Aviso key={t}>{t}</Aviso>)}
        </>
      )}
      {datos && pestana === "hacer" && modo === "cabron" && miEquipo && (
        <Cabron datos={datos} miEquipo={miEquipo} proy={proy} partidos={partidos} alineaciones={alineaciones} ahora={ahora} disponible={disponible} enNegativo={enNegativo} />
      )}
      {datos && pestana === "hacer" && modo !== "cabron" && ideas && (
        <div className="space-y-6 pt-2">
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {conIdeas.map((x) => (
              <Seccion key={x.id} icono={x.icono} titulo={x.titulo} urgente={x.urgente} ayuda={<p>{x.ayuda}</p>} n={ideas[x.id].length} nota={x.id === "pujar" && ideas.sinDinero.length > 0 && (
                <>
                  No te llega para {new Intl.ListFormat("es").format(ideas.sinDinero.map((j) => `${j.nombre} (desde ${millones(j.minimo)})`))}.{" "}
                  {ideas.paraPujar ? `Te quedan ${millones(ideas.paraPujar)}` : "No te queda nada"} para pujar en modo {ESTILOS[estilo].nombre}
                  {pujado > 0 && `, descontando ${millones(pujado)} de tus pujas pendientes`}.
                </>
              )}>
                {(limite) => <FilasConsejo lista={ideas[x.id]} limite={limite} ahora={ahora} rendimiento={rendimiento} historico={historico} />}
              </Seccion>
            ))}
            {ideas.planes.length > 0 && disponible !== null && (
              <Seccion
                icono="cambio"
                titulo={ideas.planes.some((p) => p.robo) ? "Vende para comprar" : "Vende para volver a cero"}
                n={ideas.planes.length}
                ayuda={<p>Las cláusulas se pagan con saldo, sin deuda. Aquí, a quién vender para llegar, empezando por los que menos echarías de menos. Solo salen jugadores que ya se pueden robar o que se abren en menos de una hora: a los demás aún les pueden subir la cláusula.</p>}
              >
                {(limite) => ideas.planes.slice(0, limite).map((p) => <FilaPlan key={p.robo?.id ?? "cero"} p={p} disponible={disponible} enNegativo={enNegativo} limite={ideas.limite} />)}
              </Seccion>
            )}
            {ideas.desbloqueos.length > 0 && (
              <Seccion
                icono="reloj"
                titulo="Se abren pronto"
                n={ideas.desbloqueos.length}
                ayuda={
                  <>
                    <p>Los tuyos que te podrán quitar en los próximos días, y desde cuándo.</p>
                    <p>
                      El riesgo mira el precio, los puntos y si sube, porque también se roba para alinear. En una liga real se
                      llevaron en una semana a la mitad de los de riesgo alto y a uno de cada seis de los demás.
                    </p>
                    <p>
                      Tienes 2 blindajes por jornada, que vuelven al cerrarse, de madrugada
                      {ideas.blindajesLibres !== null && `: te quedan ${ideas.blindajesLibres}`}
                      {datos.blindajes && `. En esta liga duran ${datos.blindajes.horas} horas`}. Las cláusulas no se pueden pagar
                      desde 24 horas antes de cada jornada.
                    </p>
                  </>
                }
              >
                {(limite) => ideas.desbloqueos.slice(0, limite).map((d) => <FilaDesbloqueo key={d.id} d={d} />)}
              </Seccion>
            )}
          </div>
          {enNegativo && ideas.clausulasEnEspera.length > 0 && (
            <p className="text-sm text-neutral-300">Cuando vuelvas a cero, sube la cláusula de {ideas.clausulasEnEspera.join(", ")}.</p>
          )}
          {invitado && esMio && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Bloqueado titulo="Ofertas que recibes">Cuáles aceptar y cuáles esperar.</Bloqueado>
              <Bloqueado titulo="Avisos en el móvil">Antes de un robo que puedes pagar, y antes de que te quiten a alguien.</Bloqueado>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 text-sm text-neutral-400">
            <p>{sinIdeas.length > 0 && <>Sin novedades en {new Intl.ListFormat("es").format(sinIdeas.map((x) => x.corto))}.</>}</p>
            <Info titulo="Qué tienen en cuenta">
              <p>Valor, rendimiento, próximo rival y saldo. Son estimaciones propias y no conocen las noticias de última hora.</p>
              <Leyenda leido={onces && hace(ahora - Date.parse(onces.actualizadoEn))} />
            </Info>
          </div>
        </div>
      )}
      {datos && pestana !== "saldos" && miEquipo && <div className="max-w-sm pt-2"><VerComo datos={datos} miEquipo={miEquipo} elegir={liga.elegirEquipo} /></div>}
    </div>
  );
}
