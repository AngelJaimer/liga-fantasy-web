import { useState } from "react";
import DescargarAnalisis from "@/components/DescargarAnalisis";
import { CONTROL } from "@/components/Campo";
import { Aviso, Explicacion, REJILLA, Segmentos, TARJETA } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { corto, fechaHora } from "@/lib/formato";
import { puedePagar } from "@/lib/pagadores";
import { abreEn, textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import type { Desglose, Habitos, Partida, SaldoRival } from "@/worker/src/saldos";

// El `|| 0` evita el «-0 M€».
const millones = (n: number) =>
  `${(Math.round(n / 1e5) / 10 || 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;

/** Con un rango más ancho, que el saldo real caiga dentro no demuestra nada. */
const RANGO_FIABLE = 30e6;

type Modelo = "auto" | "criterio";
const MODELOS: [Modelo, string, string][] = [
  ["auto", "Estimación", "Prueba miles de historias posibles con lo que se sabe de cada mánager y se queda con las que cuadran. El margen es donde cae 8 de cada 10 veces."],
  ["criterio", "Mi criterio", "Eliges tú cuánto sube cláusulas cada rival. Los que no toques se quedan con la estimación."],
];
const CRITERIOS: [string, number][] = [["Casi siempre", 0.95], ["A menudo", 0.7], ["A veces", 0.4], ["Casi nunca", 0.1]];

const CLAVE_MODELO = "liga-fantasy-modelo-saldos";
const CLAVE_CRITERIOS = "liga-fantasy-criterio-saldos";

// Solo se llama en el navegador: sin datos de la liga, esta pantalla no se pinta.
function leerGuardado<T>(clave: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(clave) ?? "null");
  } catch {
    return null;
  }
}

function Perfil({ h }: { h: Habitos }) {
  const partes = [
    h.desbloqueados > 0 && `Ha subido la cláusula a ${h.subidos} de los ${h.desbloqueados} jugadores que tiene ya sin bloqueo`,
    h.sobreprecio !== null &&
      `ficha de LaLiga un ${Math.abs(h.sobreprecio * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} % por ${h.sobreprecio < 0 ? "debajo" : "encima"} del valor`,
  ].filter(Boolean);
  return partes.length > 0 && <p className="text-sm text-neutral-400 first-letter:uppercase">{partes.join(" · ")}.</p>;
}

function Cuentas({ d, partida }: { d: Desglose; partida?: Partida | null }) {
  const filas: [string, string][] = [
    partida ? [`Saldo real el ${fechaHora(partida.en)}`, millones(partida.saldo)] : ["Saldo inicial", "+100 M€"],
    ["Premios por puntos", `+${millones(d.premios)}`],
    ["Once ideal y ajustes", `+${millones(d.otrosPremios ?? 0)}`],
    ["Ventas a LaLiga", `+${millones(d.ventas)}`],
    ["Vendido a otros mánagers", `+${millones(d.vendidoAManagers)}`],
    ["Compras a LaLiga", `−${millones(d.compras)}`],
    ["Comprado a otros mánagers", `−${millones(d.compradoAManagers)}`],
    ["Subidas de cláusula", `−${millones(d.subidas[0])} a −${millones(d.subidas[1])}`],
    ["Recompensa diaria", `0 a +${millones(d.diarias)}`],
  ];
  return (
    <details className="text-sm text-neutral-400">
      <summary className="w-fit py-1 hover:text-neutral-100">Ver cuentas</summary>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 tabular-nums">
        {filas.map(([titulo, importe]) => (
          <div key={titulo} className="contents">
            <dt>{titulo}</dt>
            <dd className="text-right">{importe}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** El margen de cada rival en una escala común, con lo más probable marcado. */
function Rango({ bajo, alto, probable, escala }: { bajo: number; alto: number; probable: number | null; escala: [number, number] }) {
  const x = (n: number) => `${(100 * (Math.min(Math.max(n, escala[0]), escala[1]) - escala[0])) / (escala[1] - escala[0] || 1)}%`;
  return (
    <div aria-hidden className="relative h-2 rounded-full bg-neutral-800">
      <div className="absolute h-full min-w-1 rounded-full bg-neutral-500" style={{ left: x(bajo), right: `calc(100% - ${x(alto)})` }} />
      {probable !== null && <div className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-neutral-50" style={{ left: x(probable) }} />}
    </div>
  );
}

function Lista({ titulo, color, nombres }: { titulo: string; color: string; nombres: string[] }) {
  if (nombres.length === 0) return null;
  return (
    <p className="text-sm text-neutral-300">
      <span className={color}>{titulo}:</span> {nombres.join(", ")}
    </p>
  );
}

export default function SaldosRivales({ datos, miEquipo, ahora }: { datos: DatosVivos; miEquipo: string; ahora: number }) {
  const { saldos } = datos;
  const { invitado } = useLiga();
  // Los modelos de antes («tu», «habitos», «precio») pasan a la estimación.
  const [modelo, setModelo] = useState<Modelo>(() => (leerGuardado<string>(CLAVE_MODELO) === "criterio" ? "criterio" : "auto"));
  const [criterios, setCriterios] = useState(() => leerGuardado<Record<string, number>>(CLAVE_CRITERIOS) ?? {});
  if (!saldos) {
    return (
      <p className="text-sm text-neutral-400">
        Todavía no hay saldos. Si acabas de publicar esta versión, falta actualizar el Worker.
      </p>
    );
  }
  if (!saldos.completo) {
    return (
      <p className="text-sm text-neutral-400">
        Descargando el historial de la liga: {saldos.movimientos} movimientos hasta ahora. Los saldos
        salen cuando esté completo; avanza un trozo cada 30 minutos.
      </p>
    );
  }
  const nombres = new Map(datos.equipos.map((e) => [e.id, e.nombre]));
  const cerrada = ventanaCerradaHasta(datos.semana, ahora);
  // Solo los que se pueden llevar ahora mismo: sin bloqueo, sin blindaje y con el plazo abierto.
  const mios = datos.jugadores
    .filter((j) => j.equipoId === miEquipo && j.clausula && !cerrada && abreEn(j, ahora) === 0)
    .sort((a, b) => b.clausula! - a.clausula!);
  const rivales = saldos.equipos.filter((e) => e.equipoId !== miEquipo).sort((a, b) => (b.probable?.medio ?? b.max) - (a.probable?.medio ?? a.max));
  const { control, clausulas } = saldos;
  /** Lo más probable de cada rival y su margen; con un Worker anterior solo hay mínimo y máximo. */
  const verSaldo = (r: SaldoRival) => {
    if (r.partida) return { medio: null, bajo: r.min, alto: r.max };
    const criterio = modelo === "criterio" ? criterios[r.equipoId] : undefined;
    const bajo = r.probable?.bajo ?? r.min;
    const alto = r.probable?.alto ?? r.max;
    // Cuanto más sube cláusulas, más cerca del extremo bajo.
    const medio = criterio === undefined ? r.probable?.medio : Math.round(alto - criterio * (alto - bajo));
    return { medio: medio ?? null, bajo, alto };
  };
  const cambiarModelo = (m: Modelo) => {
    localStorage.setItem(CLAVE_MODELO, JSON.stringify(m));
    setModelo(m);
  };
  const cambiarCriterio = (id: string, valor: string) => {
    const nuevos = { ...criterios };
    if (valor) nuevos[id] = Number(valor);
    else delete nuevos[id];
    localStorage.setItem(CLAVE_CRITERIOS, JSON.stringify(nuevos));
    setCriterios(nuevos);
  };
  const ancho = control ? control.max - control.min : 0;
  const dentro = control && control.real >= control.min && control.real <= control.max;

  const visibles = rivales.map((r) => ({ r, ...verSaldo(r) }));
  const escala: [number, number] = [
    Math.min(0, ...visibles.map((v) => Math.min(v.bajo, v.medio ?? v.bajo))),
    Math.max(1, ...visibles.map((v) => Math.max(v.alto, v.medio ?? v.alto))),
  ];
  const aCiegas = saldos.sinPartida?.probable;

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h2 className="text-sm text-neutral-400">Cómo estimar lo más probable</h2>
        <Segmentos opciones={MODELOS.map(([id, nombre]) => [id, nombre] as const)} valor={modelo} onCambio={cambiarModelo} etiqueta="Modelo" />
        <p className="max-w-prose text-sm text-neutral-400">
          {MODELOS.find(([id]) => id === modelo)![2]}
        </p>
      </section>

      <details className={`${TARJETA} text-sm text-neutral-300`}>
        <summary>
          <span className="font-medium text-neutral-100">¿Cuánto acierta?</span>{" "}
          {control && (
            <span className={dentro ? "text-emerald-400" : "text-amber-300"}>
              Tu saldo está {dentro ? "dentro del rango" : "fuera del rango"}
            </span>
          )}
        </summary>
        <div className="space-y-2 pt-3">
          {control ? (
            <p>
              {control.partida
                ? `Siguiendo tu equipo desde el ${fechaHora(control.partida.en)}, estima entre`
                : "Con tu equipo estima entre"} {millones(control.min)} y {millones(control.max)}. Tienes{" "}
              {millones(control.real)}
              {!dentro && `, fuera por ${millones(control.real > control.max ? control.real - control.max : control.min - control.real)}`}.
              {dentro && ancho > RANGO_FIABLE && (
                <span className="text-amber-300">
                  {" "}Pero el rango es de {millones(ancho)}: demasiado ancho para fiarse de los saldos.
                </span>
              )}
            </p>
          ) : (
            <p>{invitado ? "Con tu cuenta conectada, aquí se compara con tu saldo real." : "No se pudo leer tu saldo real para compararlo."}</p>
          )}
          <p>
            {clausulas.pagadas === 0
              ? "Aún no hay ninguna cláusula que se sepa seguro que se pagó."
              : `De ${clausulas.pagadas} cláusulas que se sabe que se pagaron, ${clausulas.acertadas} cabían en el máximo estimado.`}
          </p>
          {control?.partida && aCiegas && (
            <p>
              Sin mirar tu saldo real, como con los rivales, te calcularía {millones(aCiegas.medio)}, entre{" "}
              {millones(aCiegas.bajo)} y {millones(aCiegas.alto)}:{" "}
              <span className={control.real >= aCiegas.bajo && control.real <= aCiegas.alto ? "text-emerald-400" : "text-amber-300"}>
                falla por {millones(Math.abs(aCiegas.medio - control.real))}
              </span>
              . Es la mejor pista de cuánto falla con ellos.
            </p>
          )}
          {control?.desglose && <Cuentas d={control.desglose} partida={control.partida} />}
          <Explicacion titulo="De dónde sale el rango">
            <p>
              De los movimientos de la liga{saldos.desde && ` desde el ${fechaHora(Date.parse(saldos.desde))}`}. Hay
              tres cosas que no se ven: cuántas recompensas diarias cobra cada uno
              {saldos.premium == null ? "" : " (en una liga premium, hasta 400.000 € al día)"}, qué ventas antiguas entre mánagers fueron
              cláusulas subidas y cuánto se subió a quien luego se vendió a LaLiga. La estimación las sortea, y descarta
              lo que contradice los hechos: no puntuar por estar en negativo, pagar o subir una cláusula, que en negativo no se puede, o deber más
              del 20 % del valor del equipo.
            </p>
            <p>
              La cláusula sube sola cuando el valor del jugador la supera, y eso no lo paga nadie: solo se cuenta lo
              que pasa de ahí. También baja sola, salvo que se suba aunque sea 1 €.
            </p>
            <p>
              Probada con ligas inventadas sobre precios reales, el saldo cae dentro del margen algo más de 8 de cada 10
              veces y la cifra central falla por unos 20 M€ de media y tiende a quedarse algo alta. No incluye el dinero extra que da LaLiga al empezar
              con una plantilla floja.
            </p>
          </Explicacion>
          {!invitado && <DescargarAnalisis />}
        </div>
      </details>

      {!!saldos.sinContar?.length && (
        <Aviso>Hay movimientos de dinero que no se están contando (tipos {saldos.sinContar.join(", ")}).</Aviso>
      )}
      {miEquipo && mios.length === 0 && (
        <p className="text-sm text-emerald-400">
          {cerrada
            ? `Ahora nadie puede robarte: no se pagan cláusulas hasta que empiece la jornada, en ${textoRestante(cerrada - ahora)}.`
            : "Ahora nadie puede robarte: no tienes a ningún jugador con la cláusula abierta."}
        </p>
      )}
      <ul className={REJILLA}>
        {visibles.map(({ r, medio, bajo, alto }) => {
          return (
            <li key={r.equipoId} className={`${TARJETA} space-y-3`}>
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 truncate font-cifra text-2xl font-semibold">{nombres.get(r.equipoId) ?? "—"}</h2>
                <div className="shrink-0 text-right">
                  {medio !== null && (
                    <div className="font-cifra text-2xl font-semibold tabular-nums">≈ {millones(medio)}</div>
                  )}
                  <div className={medio === null ? "font-cifra text-2xl font-semibold tabular-nums" : "text-sm tabular-nums text-neutral-400"}>
                    {medio !== null && "entre "}{millones(bajo)} {medio === null ? "–" : "y"} {millones(alto)}
                  </div>
                </div>
              </div>
              <Rango bajo={bajo} alto={alto} probable={medio} escala={escala} />
              {r.partida && (
                <p className="text-sm text-emerald-400">Seguido desde su saldo real del {fechaHora(r.partida.en)}</p>
              )}
              {miEquipo && (
                <>
                  <Lista
                    titulo="Puede robarte"
                    color="font-medium text-red-300"
                    nombres={mios.filter((j) => puedePagar(r, j.clausula!) === "seguro").map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                  />
                  <Lista
                    titulo="Quizá"
                    color="font-medium text-amber-300"
                    nombres={mios
                      .filter((j) => puedePagar(r, j.clausula!) === "quiza")
                      .map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                  />
                  {mios.length > 0 && puedePagar(r, mios.at(-1)!.clausula!) === "no" && (
                    <p className="text-sm text-neutral-400">
                      No parece que le llegue para nadie: tu cláusula abierta más barata es de {corto(mios.at(-1)!.clausula)}.
                    </p>
                  )}
                </>
              )}
              {!!r.negativas && (
                <p className="text-sm text-neutral-400">
                  Estuvo en negativo al empezar {r.negativas === 1 ? "una jornada" : `${r.negativas} jornadas`}: eso baja su máximo.
                </p>
              )}
              {r.habitos && <Perfil h={r.habitos} />}
              {modelo === "criterio" && !r.partida && (
                <label className="flex items-center gap-3 text-sm text-neutral-300">
                  <span className="shrink-0">Sube cláusulas</span>
                  <select className={CONTROL} value={criterios[r.equipoId] ?? ""} onChange={(e) => cambiarCriterio(r.equipoId, e.target.value)}>
                    <option value="">Según la estimación</option>
                    {CRITERIOS.map(([nombre, valor]) => (
                      <option key={nombre} value={valor}>{nombre}</option>
                    ))}
                  </select>
                </label>
              )}
              {r.desglose && <Cuentas d={r.desglose} partida={r.partida} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
