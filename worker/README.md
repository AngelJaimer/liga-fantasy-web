# Worker de LaLiga Fantasy

Guarda la sesión de LaLiga Fantasy y sirve los datos de tus ligas a `/ligas`, `/liga`,
`/operaciones`, `/alineaciones`, `/mercado` y `/premios`. Solo hace lecturas. La sesión nunca sale del Worker.

## Puesta en marcha

Hace falta una cuenta de Cloudflare y Node 22.19 o posterior. Desde esta carpeta:

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

El último comando imprime la URL del Worker (`https://liga-fantasy-api.….workers.dev`).

Ahora crea dos claves distintas, de al menos 16 caracteres (por ejemplo con
`openssl rand -hex 16`), y guárdalas en tu gestor de contraseñas:

- `ADMIN_KEY`: para conectar la cuenta. Solo tuya.
- `READ_KEY`: para ver `/liga`. Quien la tenga ve lo mismo que tú, incluidos los
  posibles robos. No reutilices la contraseña de la web: su hash es público.

```bash
npx wrangler secret put ADMIN_KEY
```

```bash
npx wrangler secret put READ_KEY
```

Después:

1. Abre `<URL del Worker>/admin` en Chrome de escritorio, entra con `ADMIN_KEY` y
   sigue los pasos para conectar la cuenta y elegir la liga.
2. En GitHub, crea la variable de repositorio `LIGA_API_URL` con la URL del Worker
   (Settings → Secrets and variables → Actions → Variables) y vuelve a lanzar el
   workflow de publicación.

## Actualizar el Worker

Publicar la web no actualiza el Worker. Tras cambiar algo en esta carpeta hay que
volver a desplegarlo (las claves y la sesión se conservan):

```bash
npx wrangler deploy
```

## Varias ligas

Los datos se bajan solos cada media hora. El botón **Actualizar** de la web los pide antes, con la
misma clave de lectura, como mucho una vez cada 2 minutos por liga.

En `/admin` (apartado 2) se añaden y se quitan, hasta 5. Cada una guarda sus datos aparte
y se actualiza cada media hora. Las rutas aceptan `?liga=<id>`; sin él responden con la
primera, que es la principal. De la principal se ven sin clave el mercado y los premios; de
las demás, nada. Los premios son solo de la principal, porque las reglas y los pagos son
los de ese grupo.

## Saldo de los rivales

LaLiga solo enseña el saldo propio. El de los demás se estima con el tablón de la liga
(ver `src/saldos.ts`). La primera vez se descarga todo el historial, 8 páginas por
actualización, así que puede tardar varias.

Las cláusulas, medidas con 253 traspasos de una liga real: la que se ve es lo mayor de su base
(el precio pagado, mínimo 1 M; en la plantilla inicial, 5/3 del valor) y lo que vale el jugador
ese día, así que sube y baja sola con él. Subirla cuesta la mitad de lo que se suba, y fija la base:
con la subida mínima ya no baja. Nadie pagó
nunca menos que la cláusula abierta, aunque pudiera ofrecer menos: las ofertas aceptadas llegan
casi siempre con la cláusula cerrada.

Del pasado falta información: cuántas recompensas cobró cada uno, qué ventas entre mánagers
fueron cláusulas subidas y cuánto se subió a quien luego se vendió a LaLiga. `src/estimacion.ts`
sortea esas dudas en 2.000 historias, da menos peso a las que contradicen los hechos (puntuó, no
puntuó por deuda, pagó o subió una cláusula —en negativo no se puede—, límite de deuda del 20 % del valor del equipo) y a las que no
aciertan el saldo propio, y da la cifra central y el margen donde cae 8 de cada 10 veces. Está
probado con ligas simuladas sobre precios reales, no con saldos reales de rivales: la cifra
central falla unos 20 M€ de media, tiende a quedarse algo alta y el saldo cae en el margen algo
más de 8 de cada 10 veces. `GET /analisis` (con la clave de lectura) devuelve los datos que usa, sin
nombres de mánagers, para poder repasarlo con la liga de verdad.

Si un rival te dice su saldo, apúntalo
en `/admin` (apartado 3): desde ese momento solo queda la duda de la recompensa diaria,
que en una liga premium llega a 400.000 € al día (dos anuncios de 200.000 €).
Con el equipo propio se hace solo, y sirve para comprobar que el seguimiento acierta.

## Avisos

En `/admin`, apartado 4, se conecta un bot de Telegram propio. Unos 5 minutos antes de que se
abra la cláusula de un rival llega un mensaje, solo si hay saldo disponible para pagarla, el
jugador no está lesionado ni sancionado y su proyección a 7 días supera la cláusula. Los avisos
van con una alarma del Durable Object, no con el cron, y antes de avisar se releen los datos.
El token se guarda junto a la sesión y se borra al desconectar.

También avisa, con la misma antelación, de los jugadores propios que están a punto de abrirse
si a un rival le saldría rentable pagarlos y quizá le llegue el dinero. Dice si quedan blindajes
y si alguno de esos rivales suele robar en la primera hora.

**Onces oficiales** (`src/onces.ts`): desde 75 minutos antes de cada jornada se mira cada 5 la página en
FútbolFantasy de los clubes del primer partido. En cuanto los dos onces son oficiales llega un mensaje con
quién de los propios sale y cómo queda el once sugerido. Si a falta de 40 minutos no se han podido leer, avisa
igual con el enlace para mirarlos. «Probar aviso de onces», en `/admin`, lo manda en el momento tal como esté.

## Blindajes y ofertas

- `saldosReales` (solo en los datos para revisar): cada cambio del saldo propio desde que se sigue
  la liga. Con él se puede comprobar qué comportamientos avisan de que alguien está en negativo.
- `blindajes`: cuánto duran en la liga (24 horas; 48 si es premium) y cuántos ha puesto cada
  equipo desde que se cerró la última jornada. Son 2 por jornada. Medido con 121 blindajes.
- `rapidez`: cuánto tarda cada equipo en robar desde que el jugador se puede quitar, contando el
  bloqueo de 14 días, los blindajes y las 24 horas en que no se pueden pagar cláusulas.
- `miEquipo.ofertas`: las recibidas por los jugadores propios que están a la venta. Las que haga
  otro mánager por uno que no esté a la venta no se leen: habría que preguntar por cada jugador.

## Once estimado

En las 24 horas antes de cada jornada, cada actualización guarda el once sugerido de cada equipo y los
puntos que se esperan (`lib/alineacion.ts`). Al empezar la jornada deja de cambiar. `/alineaciones` lo
devuelve, junto a los puntos que sumó cada equipo, para compararlo. Solo usa datos que ve toda la liga.
Las probabilidades de ser titular salen de `ALINEACIONES_URL`.

## Qué pasa cuando algo falla

- **La sesión caduca:** `/admin` lo dice y hay que volver a entrar. Se renueva sola
  mientras LaLiga lo permita (otro proyecto calcula unos 90 días).
- **LaLiga responde 403 o 429:** el Worker deja de llamar durante 6 horas.
- **Falla una lectura:** se conservan los últimos datos completos, y la web avisa si
  tienen más de 2 horas.

## Pruebas

```bash
npm test
```

Arranca el Worker en local contra una LaLiga falsa. No toca la cuenta real.

## Compartir una liga con un enlace

Para los demás mánagers de una liga ya conectada: entran desde el móvil, sin cuenta de LaLiga, y
eligen su equipo. Se crea en `/admin`, sección 5, o en la página **Cuenta** de cada amigo para las
suyas. El mismo enlace vale para todos; «Cambiar» crea otro y anula el anterior.

La clave va detrás de `#`, así que no llega a los registros de ningún servidor, y solo sirve para
leer esa liga. `datosGrupo` elige los campos uno a uno: no salen el saldo real, las pujas ni las
ofertas de la cuenta, y los saldos estimados se calculan aparte, sin usar ninguno real. Puede pedir datos
nuevos como mucho cada 10 minutos.

## Amigos (beta)

Cada amigo conecta su propia cuenta de LaLiga y tiene su propio Durable Object
(`amigo:<id>`), separado del principal. Las invitaciones y las claves están en otro
(`Registro`), que de ellas solo guarda resúmenes SHA-256.

1. En `/admin`, sección 6, crea una invitación. El enlace vale una vez y caduca en 14 días.
2. El amigo la abre en Chrome de ordenador, acepta y su navegador recibe una clave personal
   que quien invita no ve.
3. En la página **Cuenta** de la web conecta LaLiga, elige hasta 2 ligas y, si quiere,
   activa los avisos. Usan el bot de Telegram de la cuenta principal.

Como mucho 10 personas, contando invitaciones pendientes. En `/admin` solo se ve si cada
cuenta funciona, pero quien administra el Worker podría técnicamente acceder a lo guardado:
la web se lo dice antes de aceptar. Quitar a alguien, o que borre su cuenta, elimina todo lo suyo.

La carpeta `extension/` recoge la dirección `authredirect://` del final del login y vuelve a
la página Cuenta. Tras cambiarla hay que rehacer el zip que descarga la web:

```bash
rm -f public/extension-liga-fantasy.zip && zip -qrX public/extension-liga-fantasy.zip extension
```
