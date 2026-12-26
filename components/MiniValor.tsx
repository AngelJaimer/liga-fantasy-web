/** La forma del valor en los últimos 30 días. Las cifras van al lado: aquí solo se ve si sube o baja. */
export default function MiniValor({ valores }: { valores: number[] | undefined }) {
  if (!valores || valores.length < 2) return null;
  const min = Math.min(...valores);
  const alto = Math.max(...valores) - min || 1;
  const puntos = valores.map((v, i) => `${((i / (valores.length - 1)) * 44 + 2).toFixed(1)},${(14 - ((v - min) / alto) * 12).toFixed(1)}`);
  const sube = valores.at(-1)! >= valores[0];
  return (
    <svg viewBox="0 0 48 16" aria-hidden className={`h-4 w-12 shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5] ${sube ? "text-emerald-400" : "text-red-400"}`}>
      <polyline points={puntos.join(" ")} />
    </svg>
  );
}
