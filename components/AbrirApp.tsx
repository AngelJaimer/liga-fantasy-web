import { BOTON_SUAVE, TRAZO } from "@/components/Ui";

/**
 * El enlace de la propia LaLiga (el de sus anuncios en las webs de los clubes) para abrir su app.
 * Solo lleva a la pantalla de inicio: no se conoce ninguno que abra a un jugador.
 * La barra tras k6nG hace falta: en iPhone la app solo recoge las direcciones «/k6nG/…». Si no está instalada, va a la tienda.
 */
const APP = "https://fantasylaliga.onelink.me/k6nG/?af_dp=fantasy%3A%2F%2Fsplashactivity&af_force_deeplink=true";

/** Solo en móviles y tabletas: en un ordenador ese enlace lleva a la portada de fantasy.laliga.com. */
export default function AbrirApp() {
  return (
    <a href={APP} rel="noreferrer" className={`${BOTON_SUAVE} hidden items-center justify-center gap-2 pointer-coarse:flex`}>
      Abrir LaLiga Fantasy
      <svg viewBox="0 0 20 20" aria-hidden className={`size-4 ${TRAZO}`}><path d="M11 4h5v5M16 4l-7 7M8 5H4v11h11v-4" /></svg>
    </a>
  );
}
