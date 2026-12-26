import { useState } from "react";
import DescargarAnalisis from "@/components/DescargarAnalisis";
import { CONTROL } from "@/components/Campo";
import { Aviso, Desplegable, Etiqueta, FILAS, Info, Segmentos } from "@/components/Ui";
import { useLiga } from "@/lib/LigaProvider";
import type { DatosVivos } from "@/lib/ligaViva";
import { fechaHora } from "@/lib/formato";
import { puedePagar } from "@/lib/pagadores";
import { abreEn, textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import type { Desglose, Habitos, Partida, SaldoRival } from "@/worker/src/saldos";

// El `|| 0` evita el «-0 M€».
const millones = (n: number) =>
  `${(Math.round(n / 1e5) / 10 || 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;

/** Con un rango más ancho, que el saldo real caiga dentro no demuestra nada. */
const RANGO_FIABLE = 30e6;

type Modelo = "auto" | "criterio";
const MODELOS = [["auto", "Estimación"], ["criterio", "Mi criterio"]] as const;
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
      <summary className="w-fit py-2 text-neutral-300">Ver cuentas</summary>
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
        Todavía no hay saldos. Pulsa actualizar, arriba a la derecha.
      </p>
    );
  }
  if (!saldos.completo) {
    return (
      <p className="text-sm text-neutral-400">
        Descargando el historial de la liga ({saldos.movimientos} movimientos). Puede tardar unas horas.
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
      <div className="flex items-center justify-between gap-2">
        <Segmentos opciones={MODELOS} valor={modelo} onCambio={cambiarModelo} etiqueta="Cómo estimar" />
        <Info titulo="De dónde salen los saldos">
          <p>
            De los movimientos de la liga{saldos.desde && ` desde el ${fechaHora(Date.parse(saldos.desde))}`}. LaLiga no enseña tres
            cosas: las recompensas diarias que cobra cada uno
            {saldos.premium == null ? "" : " (en una liga premium, hasta 400.000 € al día)"}, qué ventas antiguas entre mánagers fueron
            cláusulas subidas y cuánto se subió a quien luego se vendió.
          </p>
          <p>
            <b>Estimación</b> prueba miles de historias posibles y se queda con las que cuadran con lo que sí se sabe. En pruebas, el
            saldo cae en el margen 8 de cada 10 veces, y la cifra central falla unos 20 M€ de media, casi siempre por alta.
          </p>
          <p><b>Mi criterio</b> te deja decir cuánto sube cláusulas cada rival.</p>
          <p>La cláusula sube sola cuando el valor la supera, y eso no lo paga nadie: solo se cuenta lo que pasa de ahí.</p>
        </Info>
      </div>
      {!!saldos.sinContar?.length && (
        <Aviso>Hay movimientos de dinero que no se están contando (tipos {saldos.sinContar.join(", ")}).</Aviso>
      )}
      {miEquipo && mios.length === 0 && (
        <p className="text-sm text-emerald-400">
          {cerrada ? `Nadie puede robarte: cláusulas cerradas ${textoRestante(cerrada - ahora)} más.` : "Nadie puede robarte ahora: no tienes cláusulas abiertas."}
        </p>
      )}
      <ul className={FILAS}>
        {visibles.map(({ r, medio, bajo, alto }) => {
          const seguro = mios.filter((j) => puedePagar(r, j.clausula!) === "seguro");
          const quiza = mios.filter((j) => puedePagar(r, j.clausula!) === "quiza");
          const conPrecio = (js: typeof mios) => js.map((j) => `${j.nombre} (${millones(j.clausula!)})`);
          return (
            <li key={r.equipoId}>
              <Desplegable
                resumen={
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate font-medium">{nombres.get(r.equipoId) ?? "—"}</span>
                      <span className="shrink-0 font-cifra text-2xl font-semibold leading-none tabular-nums">
                        {medio !== null ? `≈ ${millones(medio)}` : `${millones(bajo)} – ${millones(alto)}`}
                      </span>
                    </div>
                    <Rango bajo={bajo} alto={alto} probable={medio} escala={escala} />
                    {miEquipo && seguro.length + quiza.length > 0 && (
                      <Etiqueta tono={seguro.length ? "mal" : "cuidado"}>
                        {seguro.length ? `Puede robarte a ${seguro.length}` : `Quizá pueda robarte a ${quiza.length}`}
                      </Etiqueta>
                    )}
                  </div>
                }
              >
                <p className="text-sm text-neutral-400">Entre {millones(bajo)} y {millones(alto)}</p>
                {r.partida && <p className="text-sm text-emerald-400">Seguido desde su saldo real del {fechaHora(r.partida.en)}</p>}
                {miEquipo && (
                  <>
                    <Lista titulo="Puede robarte" color="font-medium text-red-300" nombres={conPrecio(seguro)} />
                    <Lista titulo="Quizá" color="font-medium text-amber-300" nombres={conPrecio(quiza)} />
                    {mios.length > 0 && seguro.length + quiza.length === 0 && <p className="text-sm text-neutral-400">No parece que le llegue para ninguno de los tuyos.</p>}
                  </>
                )}
                {!!r.negativas && (
                  <p className="text-sm text-neutral-400">Empezó {r.negativas === 1 ? "una jornada" : `${r.negativas} jornadas`} en negativo.</p>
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
              </Desplegable>
            </li>
          );
        })}
      </ul>

      <div className={FILAS}>
        <Desplegable
          resumen={
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium">¿Cuánto acierta?</span>
              {control && <span className={`text-sm ${dentro ? "text-emerald-400" : "text-amber-300"}`}>Tu saldo, {dentro ? "dentro del margen" : "fuera del margen"}</span>}
            </div>
          }
        >
          <div className="space-y-2 text-sm text-neutral-300">
            {control?.partida && aCiegas ? (
              <p>
                Sin mirar tu saldo real, como con los rivales, te calcularía {millones(aCiegas.medio)}, entre {millones(aCiegas.bajo)} y{" "}
                {millones(aCiegas.alto)}. Tienes {millones(control.real)}:{" "}
                <span className={control.real >= aCiegas.bajo && control.real <= aCiegas.alto ? "text-emerald-400" : "text-amber-300"}>
                  falla por {millones(Math.abs(aCiegas.medio - control.real))}
                </span>
                .
              </p>
            ) : control ? (
              <p>Con tu equipo estima entre {millones(control.min)} y {millones(control.max)}. Tienes {millones(control.real)}.</p>
            ) : (
              <p>{invitado ? "Con tu cuenta conectada, aquí se compara con tu saldo real." : "No se pudo leer tu saldo real para compararlo."}</p>
            )}
            {control && !dentro && (
              <p className="text-amber-300">Siguiendo tus movimientos, se sale por {millones(control.real > control.max ? control.real - control.max : control.min - control.real)}.</p>
            )}
            {dentro && ancho > RANGO_FIABLE && <p className="text-amber-300">El margen es de {millones(ancho)}: demasiado ancho para fiarse.</p>}
            {clausulas.pagadas > 0 && <p>{clausulas.acertadas} de {clausulas.pagadas} cláusulas pagadas cabían en el saldo estimado.</p>}
            {control?.desglose && <Cuentas d={control.desglose} partida={control.partida} />}
            {!invitado && <DescargarAnalisis />}
          </div>
        </Desplegable>
      </div>
    </div>
  );
}
