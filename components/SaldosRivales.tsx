import { useState } from "react";
import type { DatosVivos } from "@/lib/ligaViva";
import { eur, fechaHora } from "@/lib/formato";
import { abreEn, textoRestante, ventanaCerradaHasta } from "@/lib/robos";
import { saldoConFrecuencia, saldoProbable, type Desglose, type Habitos, type Partida, type SaldoRival } from "@/worker/src/saldos";

// El `|| 0` evita el «-0 M€».
const millones = (n: number) =>
  `${(Math.round(n / 1e5) / 10 || 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;

/** Con un rango más ancho, que el saldo real caiga dentro no demuestra nada. */
const RANGO_FIABLE = 30e6;

/** Con un fallo mayor en el equipo propio, los hábitos no se eligen solos. */
const FALLO_ADMISIBLE = 15e6;

type Modelo = "tu" | "habitos" | "criterio";
const MODELOS: [Modelo, string, string][] = [
  ["tu", "Como tú", "Supone que todos subieron cláusulas en la misma proporción que tú. Con tu equipo acierta siempre, porque sale de él."],
  ["habitos", "Por hábitos", "Mira cuántas cláusulas ha subido cada uno en los jugadores que tiene, y lo aplica a los que vendió."],
  ["criterio", "A mi criterio", "Eliges tú cuánto sube cláusulas cada rival. Los que no toques van por sus hábitos."],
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
  return partes.length > 0 && <p className="text-xs text-neutral-400 first-letter:uppercase">{partes.join(" · ")}.</p>;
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
      <summary className="cursor-pointer py-1">Ver cuentas</summary>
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
  const propio = saldos?.sinPartida?.porHabitos ?? null;
  const fallo = propio === null || !saldos?.control ? null : Math.abs(propio - saldos.control.real);
  const modelo = guardado ?? (fallo !== null && fallo <= FALLO_ADMISIBLE ? "habitos" : "tu");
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
    const frecuencia = (modelo === "criterio" ? criterios[r.equipoId] : undefined) ?? r.habitos?.frecuencia;
    return frecuencia == null ? null : saldoConFrecuencia(r, frecuencia);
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

  return (
    <div className="space-y-3">
      <p className="text-xs text-neutral-500">
        Estimado con los movimientos de la liga{saldos.desde && ` desde el ${fechaHora(Date.parse(saldos.desde))}`}.
        El máximo supone que cobran la recompensa todos los días; el mínimo, que nunca y que subieron
        cláusulas todo lo posible: en las ventas antiguas a otros mánagers
        no se sabe si pagaron la cláusula o fue una oferta aceptada. No incluye el dinero extra que da LaLiga al
        empezar con una plantilla floja, ni algunas subidas antiguas de jugadores que ya vendieron.
      </p>
      <div className="rounded-lg border border-neutral-800 p-3 text-sm text-neutral-300 space-y-1">
        <p className="font-medium">¿Cuánto acierta?</p>
        {control ? (
          <p>
            {control.partida
              ? `Siguiendo tu equipo desde el ${fechaHora(control.partida.en)}, estima entre`
              : "Con tu equipo estima entre"} {millones(control.min)} y {millones(control.max)}. Tienes{" "}
            {millones(control.real)}:{" "}
            <span className={dentro ? "text-emerald-400" : "text-amber-300"}>
              {dentro
                ? "dentro del rango"
                : `fuera por ${millones(control.real > control.max ? control.real - control.max : control.min - control.real)}`}
            </span>
            .
            {dentro && ancho > RANGO_FIABLE && (
              <span className="text-amber-300">
                {" "}
                Pero el rango es de {millones(ancho)}: demasiado ancho para fiarse de los saldos.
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
        {!!saldos.sinContar?.length && (
          <p className="text-amber-300">
            Hay movimientos de dinero que no se están contando (tipos {saldos.sinContar.join(", ")}).
          </p>
        )}
        {control?.desglose && <Cuentas d={control.desglose} partida={control.partida} />}
      </div>
      <div className="space-y-2 rounded-lg border border-neutral-800 p-3 text-sm text-neutral-300">
        <p className="font-medium">Modelo para «lo más probable»</p>
        <div className="flex flex-wrap gap-2">
          {MODELOS.map(([id, nombre]) => (
            <button
              key={id}
              type="button"
              aria-pressed={modelo === id}
              onClick={() => cambiarModelo(id)}
              className={`rounded-md px-3 py-2 ${modelo === id ? "bg-emerald-600 text-white font-semibold" : "bg-neutral-900"}`}
            >
              {nombre}
            </button>
          ))}
        </div>
        <p className="text-neutral-400">{MODELOS.find(([id]) => id === modelo)![2]} El rango no cambia.</p>
        {fallo !== null && (
          <p>
            Por hábitos, tu equipo saldría con {millones(propio!)} y tienes {millones(control!.real)}:{" "}
            <span className={fallo <= FALLO_ADMISIBLE ? "text-emerald-400" : "text-amber-300"}>falla por {millones(fallo)}</span>.
          </p>
        )}
      </div>
      {!miEquipo && (
        <p className="text-sm text-amber-300">Elige tu equipo en «Buscar robos» para ver quién puede robarte jugadores.</p>
      )}
      {miEquipo && mios.length === 0 && (
        <p className="text-sm text-emerald-400">
          {cerrada
            ? `Ahora nadie puede robarte: no se pagan cláusulas hasta que empiece la jornada, en ${textoRestante(cerrada - ahora)}.`
            : "Ahora nadie puede robarte: no tienes a ningún jugador con la cláusula abierta."}
        </p>
      )}
      <ul className="space-y-3">
        {rivales.map((r) => (
          <li key={r.equipoId} className="rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium">{nombres.get(r.equipoId) ?? "—"}</span>
              <span className="font-semibold tabular-nums">
                {millones(r.min)} – {millones(r.max)}
              </span>
            </div>
            {r.partida ? (
              <p className="text-xs text-emerald-400">Seguido desde su saldo real del {fechaHora(r.partida.en)}</p>
            ) : (
              r.max - r.min > RANGO_FIABLE && (
                <p className="text-xs text-amber-300">
                  {probable(r) !== null && `Lo más probable, unos ${millones(probable(r)!)}. `}
                  Muy aproximado: falta un saldo real de partida.
                </p>
              )
            )}
            {r.habitos && <Perfil h={r.habitos} />}
            {modelo === "criterio" && !r.partida && (
              <label className="flex items-center gap-2 text-sm text-neutral-300">
                Sube cláusulas
                <select
                  className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1"
                  value={criterios[r.equipoId] ?? ""}
                  onChange={(e) => cambiarCriterio(r.equipoId, e.target.value)}
                >
                  <option value="">Según sus hábitos</option>
                  {CRITERIOS.map(([nombre, valor]) => (
                    <option key={nombre} value={valor}>{nombre}</option>
                  ))}
                </select>
              </label>
            )}
            {miEquipo && (
              <>
                <Lista
                  titulo="Puede robarte"
                  color="text-red-400"
                  nombres={mios.filter((j) => j.clausula! <= r.min).map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                />
                <Lista
                  titulo="Quizá"
                  color="text-amber-300"
                  nombres={mios
                    .filter((j) => j.clausula! > r.min && j.clausula! <= r.max)
                    .map((j) => `${j.nombre} (${millones(j.clausula!)})`)}
                />
                {mios.length > 0 && mios.at(-1)!.clausula! > r.max && (
                  <p className="text-sm text-neutral-500">
                    No parece que le llegue para nadie: tu cláusula abierta más barata es de {eur(mios.at(-1)!.clausula)}.
                  </p>
                )}
              </>
            )}
            {r.desglose && <Cuentas d={r.desglose} partida={r.partida} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
