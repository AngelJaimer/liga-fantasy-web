import { Etiqueta } from "@/components/Ui";
import { margen, margenMaximo, type Precio, type Robo } from "@/lib/robos";

/** Verde si se gana con una venta normal, ámbar si hace falta la mejor oferta y rojo si no basta ni con esa. */
export const colorMargen = (r: Robo) =>
  (margen(r) ?? 0) > 0 ? "text-emerald-400" : (margenMaximo(r) ?? 0) > 0 ? "text-amber-300" : "text-red-400";

export function EtiquetaPrecio({ precio, tuyo }: { precio: Precio | null; tuyo?: boolean }) {
  if (!precio) return null;
  if (tuyo) return <Etiqueta tono="cuidado">Goloso</Etiqueta>;
  return precio === "chollo" ? <Etiqueta tono="fuerte">Chollo</Etiqueta> : <Etiqueta tono="bien">Buen precio</Etiqueta>;
}

export const AyudaPrecio = () => (
  <p>
    <EtiquetaPrecio precio="chollo" /> se espera ganar un 10 % o más con una venta normal, y{" "}
    <EtiquetaPrecio precio="bueno" /> entre un 3 % y un 10 %.
  </p>
);
