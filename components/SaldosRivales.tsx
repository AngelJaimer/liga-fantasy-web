import { useState } from "react";
import { CONTROL } from "@/components/Campo";
import { Aviso, Explicacion, REJILLA, Segmentos, TARJETA } from "@/components/Ui";
import type { DatosVivos } from "@/lib/ligaViva";
import { corto, fechaHora } from "@/lib/formato";
import { abreEn, textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { TODO_SUBIDAS, cobroSupuesto, saldoConFrecuencia, saldoProbable, type Desglose, type Habitos, type Partida, type SaldoRival } from "@/worker/src/saldos";

// El `|| 0` evita el «-0 M€».
const millones = (n: number) =>
  `${(Math.round(n / 1e5) / 10 || 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;

const porcentaje = (n: number) => `${Math.round(n * 100)} %`;

/** Con un rango más ancho, que el saldo real caiga dentro no demuestra nada. */
const RANGO_FIABLE = 30e6;

/** Con un fallo mayor en el equipo propio, los hábitos no se eligen solos. */
const FALLO_ADMISIBLE = 15e6;

type Modelo = "tu" | "habitos" | "precio" | "criterio";
const MODELOS: [Modelo, string, string][] = [
  ["tu", "Como tú", "Supone que todos subieron cláusulas en la misma proporción que tú. Con tu equipo acierta siempre, porque sale de él."],
  ["habitos", "Hábitos", "Mira cuántas cláusulas ha subido cada uno en los jugadores que tiene, y lo aplica a los que vendió."],
  ["precio", "Precio", "Quien se vendió por menos de su valor salió por la cláusula, porque nadie acepta una oferta así; una cifra redonda parece una oferta. El resto cuenta como cláusulas subidas: nadie ofrece más de lo que cuesta una cláusula abierta."],
  ["criterio", "Mi criterio", "Eliges tú cuánto sube cláusulas cada rival. Los que no toques van por sus hábitos."],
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
    h.conMotivo > 0 && `Ha subido ${h.subidos} de ${h.conMotivo} cláusulas que tenía motivo para subir`,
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

/** El rango de cada rival en una escala común, con lo más probable marcado. */
function Rango({ r, probable, escala }: { r: SaldoRival; probable: number | null; escala: [number, number] }) {
  const x = (n: number) => `${(100 * (Math.min(Math.max(n, escala[0]), escala[1]) - escala[0])) / (escala[1] - escala[0] || 1)}%`;
  return (
    <div aria-hidden className="relative h-2 rounded-full bg-neutral-800">
      <div className="absolute h-full min-w-1 rounded-full bg-neutral-500" style={{ left: x(r.min), right: `calc(100% - ${x(r.max)})` }} />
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
  const [guardado, setModelo] = useState(() => leerGuardado<Modelo>(CLAVE_MODELO));
  const [criterios, setCriterios] = useState(() => leerGuardado<Record<string, number>>(CLAVE_CRITERIOS) ?? {});
  const falloDe = (n: number | null | undefined) => (n == null || !saldos?.control ? null : Math.abs(n - saldos.control.real));
  const fallos = { habitos: falloDe(saldos?.sinPartida?.porHabitos), precio: falloDe(saldos?.sinPartida?.porPrecio) };
  // De entrada, el que menos falle con el equipo propio, si falla poco.
  const mejor = (fallos.precio ?? Infinity) <= (fallos.habitos ?? Infinity) ? "precio" : "habitos";
  const modelo = guardado ?? ((fallos[mejor] ?? Infinity) <= FALLO_ADMISIBLE ? mejor : "tu");
  // Cuántas recompensas cobra cada rival no se ve: se supone que como tú.
  const necesario = modelo === "precio" ? saldos?.sinPartida?.cobro?.precio : null;
  const cobro = cobroSupuesto(saldos);
  const fallo = modelo === "habitos" || modelo === "precio" ? fallos[modelo] : null;
  // Sin haber visto cuánto cobras, esa parte se ajusta a tu saldo: que cuadre aún no prueba nada.
  const ajustado = saldos?.cobroVisto == null && necesario != null && necesario >= 0 && necesario <= 1;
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
  const rivales = saldos.equipos.filter((e) => e.equipoId !== miEquipo).sort((a, b) => b.max - a.max);
  const { control, clausulas } = saldos;
  const probable = (r: SaldoRival) => {
    if (modelo === "tu") return saldos.tendencia == null ? null : saldoProbable(r, saldos.tendencia);
    if (modelo === "precio") return saldoConFrecuencia(r, TODO_SUBIDAS, true, cobro ?? 0.5);
    const frecuencia = (modelo === "criterio" ? criterios[r.equipoId] : undefined) ?? r.habitos?.frecuencia;
    return frecuencia == null ? null : saldoConFrecuencia(r, frecuencia, false, cobro ?? 0.5);
  };
  const coinciden = rivales.length > 0 && rivales.every(
    (r) => r.habitos?.frecuencia != null &&
      saldoConFrecuencia(r, r.habitos.frecuencia, false, cobro ?? 0.5) === saldoConFrecuencia(r, TODO_SUBIDAS, true, cobro ?? 0.5)
  );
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

  const escala: [number, number] = [Math.min(0, ...rivales.map((r) => r.min)), Math.max(1, ...rivales.map((r) => r.max))];

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h2 className="text-sm text-neutral-400">Cómo estimar lo más probable</h2>
        <Segmentos opciones={MODELOS.map(([id, nombre]) => [id, nombre] as const)} valor={modelo} onCambio={cambiarModelo} etiqueta="Modelo" />
        <p className="max-w-prose text-sm text-neutral-400">
          {MODELOS.find(([id]) => id === modelo)![2]}
          {fallo !== null && (
            <>
              {" "}
              {ajustado ? (
                `Con tu equipo cuadra solo si has cobrado el ${porcentaje(cobro!)} de las recompensas diarias posibles. ¿Te suena? Se supone lo mismo de los demás.`
              ) : (
                <>
                  Con tu equipo <span className={fallo <= FALLO_ADMISIBLE ? "text-emerald-400" : "text-amber-300"}>falla por {millones(fallo)}</span>
                  {saldos.cobroVisto != null
                    ? `, contando que cobras el ${porcentaje(saldos.cobroVisto)} de las recompensas diarias, como se te ha visto. Se supone lo mismo de los demás.`
                    : necesario == null
                      ? "."
                      : necesario < 0
                        ? " aunque no hubieras cobrado ninguna recompensa diaria. Si las cobras, falla más."
                        : " aunque hubieras cobrado todas las recompensas diarias."}
                </>
              )}
            </>
          )}
          {coinciden && (modelo === "habitos" || modelo === "precio") &&
            " Ahora mismo «Hábitos» y «Precio» dan lo mismo: los dos cuentan como subidas todas las ventas dudosas."}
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
            <p>No se pudo leer tu saldo real para compararlo.</p>
          )}
          <p>
            {clausulas.pagadas === 0
              ? "Aún no hay ninguna cláusula que se sepa seguro que se pagó."
              : `De ${clausulas.pagadas} cláusulas que se sabe que se pagaron, ${clausulas.acertadas} cabían en el máximo estimado.`}
          </p>
          {control?.partida && saldos.sinPartida && (
            <p>
              Sin usar tu saldo real, como con los rivales, saldrías entre {millones(saldos.sinPartida.min)} y{" "}
              {millones(saldos.sinPartida.max)}.
            </p>
          )}
          {control?.desglose && <Cuentas d={control.desglose} partida={control.partida} />}
          <Explicacion titulo="De dónde sale el rango">
            <p>
              De los movimientos de la liga{saldos.desde && ` desde el ${fechaHora(Date.parse(saldos.desde))}`}. El
              máximo supone que cobran todas las recompensas diarias
              {saldos.premium == null ? "" : " (en una liga premium, hasta 400.000 € al día)"}; el mínimo, que nunca y que subieron cláusulas todo
              lo posible: en las ventas antiguas a otros mánagers no se sabe si pagaron la cláusula o fue una oferta
              aceptada. No incluye el dinero extra que da LaLiga al empezar con una plantilla floja, ni algunas subidas
              antiguas de jugadores que ya vendieron.
            </p>
          </Explicacion>
        </div>
      </details>

      {!!saldos.sinContar?.length && (
        <Aviso>Hay movimientos de dinero que no se están contando (tipos {saldos.sinContar.join(", ")}).</Aviso>
      )}
      {!miEquipo && <Aviso>Elige tu equipo en «Robos» para ver quién puede robarte jugadores.</Aviso>}
      {miEquipo && mios.length === 0 && (
        <p className="text-sm text-emerald-400">
          {cerrada
            ? `Ahora nadie puede robarte: no se pagan cláusulas hasta que empiece la jornada, en ${textoRestante(cerrada - ahora)}.`
            : "Ahora nadie puede robarte: no tienes a ningún jugador con la cláusula abierta."}
        </p>
      )}
      <ul className={REJILLA}>
        {rivales.map((r) => {
          const cerca = r.partida || r.max - r.min <= RANGO_FIABLE ? null : probable(r);
          return (
            <li key={r.equipoId} className={`${TARJETA} space-y-3`}>
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 truncate font-cifra text-2xl font-semibold">{nombres.get(r.equipoId) ?? "—"}</h2>
                <div className="shrink-0 text-right">
                  {cerca !== null && (
                    <div className="font-cifra text-2xl font-semibold tabular-nums">≈ {millones(cerca)}</div>
                  )}
                  <div className={cerca === null ? "font-cifra text-2xl font-semibold tabular-nums" : "text-sm tabular-nums text-neutral-400"}>
                    {cerca !== null && "entre "}{millones(r.min)} {cerca === null ? "–" : "y"} {millones(r.max)}
                  </div>
                </div>
              </div>
              <Rango r={r} probable={cerca} escala={escala} />
              {r.partida && (
                <p className="text-sm text-emerald-400">Seguido desde su saldo real del {fechaHora(r.partida.en)}</p>
              )}
              {miEquipo && (
                <>
                  <Lista
                    titulo="Puede robarte"
                    color="font-medium text-red-300"
                    nombres={mios.filter((j) => j.clausula! <= r.min).map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                  />
                  <Lista
                    titulo="Quizá"
                    color="font-medium text-amber-300"
                    nombres={mios
                      .filter((j) => j.clausula! > r.min && j.clausula! <= r.max)
                      .map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                  />
                  {mios.length > 0 && mios.at(-1)!.clausula! > r.max && (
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
                    <option value="">Según sus hábitos</option>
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
