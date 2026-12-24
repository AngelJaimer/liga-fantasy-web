import type { DatosVivos } from "@/lib/ligaViva";
import { eur, fechaHora } from "@/lib/formato";
import { saldoProbable, type Desglose, type Partida, type Saldos } from "@/worker/src/saldos";

// El `|| 0` evita el «-0 M€».
const millones = (n: number) =>
  `${(Math.round(n / 1e5) / 10 || 0).toLocaleString("es-ES", { maximumFractionDigits: 1 })} M€`;

/** Con un rango más ancho, que el saldo real caiga dentro no demuestra nada. */
const RANGO_FIABLE = 30e6;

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

/** ¿Empezó con más dinero quien recibió una plantilla floja? Se mira con el equipo propio. */
function PruebaInicial({ prueba, nombres }: { prueba: NonNullable<Saldos["prueba"]>; nombres: Map<string, string> }) {
  const { faltan, plantillas } = prueba;
  if (plantillas.length === 0) return null;
  const media = plantillas.reduce((n, p) => n + p.valor, 0) / plantillas.length;
  return (
    <details className="rounded-lg border border-neutral-800 p-3 text-sm text-neutral-400" open>
      <summary className="cursor-pointer font-medium text-neutral-300">Prueba: plantillas iniciales</summary>
      <p className="py-2">
        LaLiga da dinero extra a quien empieza con una plantilla floja. Aún no se usa en los saldos.
        {faltan && ` A tu cuenta le faltan por explicar entre ${millones(faltan[0])} y ${millones(faltan[1])}.`}
      </p>
      <dl className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-0.5 tabular-nums">
        {[...plantillas].sort((a, b) => a.valor - b.valor).map((p) => (
          <div key={p.equipoId} className="contents">
            <dt>
              {nombres.get(p.equipoId) ?? "—"} ({p.jugadores} jug.{p.sinValor > 0 && `, ${p.sinValor} sin valor`})
            </dt>
            <dd className="text-right">{millones(p.valor)}</dd>
            <dd className="text-right">
              {p.valor > media && "+"}
              {millones(p.valor - media)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="pt-2 text-xs">Valor al entrar en la liga y diferencia con la media ({millones(media)}).</p>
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

export default function SaldosRivales({ datos, miEquipo }: { datos: DatosVivos; miEquipo: string }) {
  const { saldos } = datos;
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
  const mios = datos.jugadores
    .filter((j) => j.equipoId === miEquipo && j.clausula)
    .sort((a, b) => b.clausula! - a.clausula!);
  const rivales = saldos.equipos.filter((e) => e.equipoId !== miEquipo).sort((a, b) => b.max - a.max);
  const { control, clausulas } = saldos;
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
      {saldos.prueba && <PruebaInicial prueba={saldos.prueba} nombres={nombres} />}
      {!miEquipo && (
        <p className="text-sm text-amber-300">Elige tu equipo en «Buscar robos» para ver quién puede pagar tus cláusulas.</p>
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
                  {saldos.tendencia != null && r.suelo !== undefined &&
                    `Lo más probable, unos ${millones(saldoProbable(r, saldos.tendencia))}, si sube cláusulas como tú. `}
                  Muy aproximado: falta un saldo real de partida.
                </p>
              )
            )}
            {miEquipo && (
              <>
                <Lista
                  titulo="Puede pagarte"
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
                    No parece que le llegue para nadie: tu cláusula más barata es de {eur(mios.at(-1)!.clausula)}.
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
