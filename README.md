# Liga Fantasy 2026/27

Web para la liga fantasy del grupo: premios acumulados (calculados con los
resultados reales de cada jornada), el mercado real de la liga y un buscador de robos con
las plantillas y cláusulas reales de los rivales.

**En vivo:** https://angeljaimer.github.io/liga-fantasy-web/ (pide la
contraseña del grupo).

## Cómo funciona

Es un sitio estático (Next.js con `output: "export"`, publicado en GitHub
Pages) más un Worker de Cloudflare que lee LaLiga Fantasy.

- **`/`** (Mi liga): los premios y la clasificación. El Worker calcula los premios con los
  resultados de cada jornada y las reglas del grupo (los importes están en
  `worker/src/premios.ts`). No tiene en cuenta la entrada ni quién la ha pagado.
- **La liga se elige en la cabecera** y vale para todas las páginas
  (`lib/LigaProvider.tsx`). Los premios en euros son solo de la principal: en las
  demás, `/` enseña las jornadas ganadas.
- **`/mercado`**: cómo fichar. «En venta» son los jugadores que hay ahora en el mercado, con una
  estimación de puja rentable. Lo ve todo el grupo, sin clave: el Worker solo publica jugador,
  precio y cierre, sin nombres de mánagers ni pujas. «Robos» y «Cuenta atrás» son las cláusulas
  de los rivales y cuándo se abren, con las que saldrán a buen precio marcadas (`precioDe`, en
  `lib/robos.ts`). Las tres usan la misma ficha (`components/FichaJugador.tsx`), con una línea de
  rendimiento (`lib/rendimiento.ts`): puntos, últimas 4 jornadas, amarillas, % de titular ante su
  próximo rival y los puntos que ya tenga de un partido adelantado.
- **`/inteligencia`** (Liga Intelligence, beta): lo que calculamos nosotros. «Qué hacer» con tu
  equipo (cláusulas que conviene subir, a quién vender, por quién pujar, a quién robar y a quién
  fichar, con las reglas de `lib/inteligencia.ts`; «Puntos ya hechos» son los que puntuaron 8 o
  más en un partido adelantado de una jornada futura), la «Alineación» que se sugiere para la próxima
  jornada (`lib/alineacion.ts`), los perfiles de los «Rivales» y sus «Saldos»
  estimados (`worker/src/saldos.ts` y `worker/src/estimacion.ts`).
- **Diseño**: lo importante a la vista y el porqué al pulsar. Las explicaciones van detrás de un «?»
  (`Info`) o dentro de cada fila (`Desplegable`), los dos en `components/Ui.tsx`. Verde, rojo y ámbar
  solo significan ganar, perder y cuidado.
- **`/liga`** ya solo lleva a donde está ahora cada pestaña de la antigua «Mi liga».

Salvo los premios y lo que está en venta, todo pide una clave. Hay tres, y se comprueban en el servidor:

| Clave | Quién la tiene | Qué ve |
| --- | --- | --- |
| De lectura | Quien administra el Worker | Todo lo de la cuenta principal |
| Personal (`amigo.…`) | Quien conecta su cuenta con una invitación | Todo lo de la suya |
| Enlace de una liga (`grupo.…`) | Cualquiera de esa liga, sin cuenta | Esa liga y los consejos, sin el saldo real, las pujas ni las ofertas de quien la conectó |

Quien entra con el enlace elige su equipo y puede escribir su saldo: las dos cosas se quedan en su
navegador (`lib/invitado.ts`). Lo que solo da una cuenta conectada se enseña apagado, con la
explicación de cómo conseguirlo (`components/Bloqueado.tsx`).

- **Un gate de contraseña** (`components/PasswordGate.tsx`) protege todo el
  sitio — no es seguridad real (el sitio es estático y público, cualquiera
  con paciencia podría sacar el hash del JS servido), solo un filtro para
  que no entre cualquiera que se tropiece con el enlace.

## Conexión con la API de LaLiga Fantasy

La web enseña la liga real: plantillas, cláusulas, mercado y clasificación. Tiene dos piezas:

- **Un Worker de Cloudflare** (`worker/`, con su propio
  [README](worker/README.md)) que guarda la sesión de LaLiga, la renueva solo y
  descarga plantillas y mercado cada 30 minutos. Es de solo lectura: no puede pujar ni
  pagar cláusulas. Los datos se piden con una clave que se comprueba
  en el servidor, no con la contraseña de la web.
- **`scripts/calcular-proyecciones.mjs`**, que corre en el workflow diario, baja
  de la API pública (sin login) el histórico de valor de cada jugador y genera
  `public/proyecciones.json`.

- **`scripts/calcular-partidos.mjs`** genera `public/partidos.json` (próximos
  rivales, puntos y minutos de cada jornada). La fórmula de puntos esperados y cómo se probó están
  en `lib/puntos.ts`.

**Alineación:** prueba todas las formaciones que deja la liga y se queda con la que más puntos espera,
contando con el capitán, el suplente de cada línea y el entrenador solo si la liga los tiene activados.
El % de titular es el de FútbolFantasy; si aún no está publicado sale de las últimas 5 jornadas y lleva
un «~». Se puede ver el promedio de cada jugador en vez de sus puntos esperados. También dice a qué hora, en la del navegador, salen los onces oficiales del primer
partido y a quién mirar; quien tenga los avisos puestos lo recibe por Telegram. El Worker guarda la estimación justo antes de cada jornada, y «Estimado y real» la compara con
lo que sumaron esos jugadores.

**Modo Cabrón:** a quién robar para que un rival no llegue a un once completo (`lib/cabron.ts`). LaLiga
anula la jornada a quien alinea a menos de 11, y en la liga real que se usó para medir ya había
pasado cuatro veces. Prueba hasta 3 robos por rival contra todas las formaciones de la API: 7 en las
ligas normales y 5 más en las premium que las tengan activadas (`masFormaciones`). También busca
cómo obligarlo a alinear a lesionados, sancionados o suplentes. Solo cuenta con quien se puede
quitar antes de que cierren las cláusulas, 24 horas antes de la jornada.

**Riesgo de robo:** en «Se abren pronto», los que no hace falta proteger por dinero dicen si corren
riesgo alto o bajo de que se los lleven, porque también se roba para alinear. Cuentan la cláusula
frente al valor, los puntos de las 4 últimas jornadas, si sube y lo que cuesta. Medido en una liga
de nueve con 365 cláusulas que se abrieron, y probado con las posteriores: se llevaron en una
semana al 54 % de los de riesgo alto y al 16 % de los de bajo.

**A quién blindar:** cada mánager tiene 2 blindajes por jornada, gratis, que valen también en
negativo pero no durante los 14 días de bloqueo. Van a quienes más se perdería de aquí a que
vuelvan, y se intenta que acaben cuando las cláusulas ya están cerradas (`lib/blindajes.ts`).

**Cuánto arriesgar:** tres estilos (`lib/estilos.ts`). El prudente no se endeuda y busca titulares
con partido asequible; el equilibrado se endeuda hasta lo que cubrirían los suplentes; el agresivo
usa toda la deuda y vende con la última oferta antes de la jornada. La web dice cuál conviene
comparando lo que daría endeudarse con lo que se perdería si los rivales con dinero se llevan a
los que quedan sin blindaje: en negativo no se pueden subir cláusulas. El estilo también decide el
plazo de la puja máxima: hasta el partido del jugador, 7 o 14 días. Lo que el agresivo compra con
deuda se calcula hasta la jornada, que es cuando tiene que venderlo. En negativo no se recomienda
subir ninguna cláusula: usa un blindaje si sobra, y si no, dice cuáles subir al volver a cero.

**Quién va a ser titular:** las alineaciones probables de FútbolFantasy. Las lee
`.github/workflows/alineaciones.yml` cada media hora si el partido está cerca, y si no una o varias
veces al día, y las guarda en la rama `datos`, que la web lee directamente sin volver a publicarse.
Los jugadores se emparejan por su valor y sus puntos exactos (`scripts/alineaciones.mjs`).

**Pujas pendientes:** LaLiga las descuenta de lo disponible, no del saldo. Cuentan para lo que queda
por pujar, pero solo se aconseja vender para volver a cero si el saldo real es negativo. Si alguien
interesa y no llega el dinero, sale en «Puja» como fuera de alcance.

**Cuándo aceptar una oferta:** LaLiga ofrece cada día al azar entre un 10 % menos y un 10 % más
del valor (medido en 727 ventas). Se acepta si supera lo que cabe esperar de las que quedan por
llegar en una semana: un 6 % más del valor si no se mueve, más si el jugador sube y menos si baja o
si hay que salir del negativo antes de la jornada (`lib/ventas.ts`). Contar con siete ofertas y no con
tres da entre 7 y 10 puntos más sobre el valor con los que suben, probado en tres periodos.
Si es probable que no sea titular, solo se cuentan las de antes de su partido: en 3.552 casos de
jugadores que subían, esperar a después dio de media un 5 % sobre el valor a los que no jugaron (antes,
un 7 %) y entre un 15 y un 19 % a los que sí (antes, un 10 %). El rival apenas cambió el resultado.

**Cuándo fijar una cláusula:** si es igual que el valor del jugador, baja con él. Liga Intelligence
avisa de los tuyos que probablemente bajen en 7 días, porque subirla 1 € la deja donde está. En
negativo no se puede.

**Lo que cuesta un jugador aún bloqueado:** su cláusula nunca está por debajo de su valor, así
que el margen se calcula con lo que se espera que cueste el día que se abra.

**Lo que se gana con un robo:** LaLiga ofrece cada día entre un 10 % menos y un 10 % más del valor
por quien está a la venta. El margen potencial a 14 días cuenta con la oferta máxima. Para marcar
los buenos precios y dar consejos y avisos se usa una venta normal, un 5 % por encima. En 79 robos
reales vendidos luego a LaLiga se ganaron 140 M€: así salían 127 M€, y contando solo el valor, 22 M€.

**Cómo se calcula la probabilidad de recuperar una cláusula:** se agrupan todos
los casos de la temporada por el último cambio diario de valor y se mira en qué
fracción alguna de las ofertas diarias de LaLiga alcanzó el precio de la cláusula en
los 7 o 14 días siguientes; las ofertas se simulan al azar sobre los valores reales. Es una estimación propia: no sabe de lesiones, partidos ni
traspasos. Cada ejecución la valida entrenando con lo antiguo y midiendo el
error en los 15 días más recientes (`validacion` en el JSON, que mide hasta dónde llega el valor). El 24/12/2026 el
error (Brier) a 14 días fue 0,10 frente a 0,17 sin modelo, y a 7 días 0,06 frente
a 0,12. Es algo optimista en las
probabilidades bajas.

**Los que valen menos de 1 M€ y los entrenadores** tienen cada uno su modelo (`baratos` y
`entrenadores` en el JSON), porque su valor se mueve distinto. Aciertan menos, sobre todo cuando la
cláusula queda lejos del valor, así que se enseñan en Mercado pero no entran en los consejos ni en
los avisos (`soloSeguros`, en `lib/robos.ts`). «Sin dato» queda para quien aún no tiene histórico.

La **puja rentable** de `/mercado` sale del mismo modelo: es el valor esperado al final del plazo más
un 5 %, lo que se suele cobrar al vender a LaLiga (`alVender`, igual que el margen de los robos). El
plazo se elige: hasta el próximo partido del jugador (por defecto), 7 o 14 días. Hasta el partido
cuenta solo las ofertas diarias que caben, y con menos de cinco el extra es menor (`umbralOferta`): con
una sola, 0 %. En Liga Intelligence lo decide el estilo. Probado con periodos que el modelo no había visto, pagando
justo esa cifra se queda cerca del equilibrio: entre +0,2 % y −0,9 % de media con ventas de 2 a 6 días. La regla anterior usaba el valor más
alto de esos 14 días y se recuperaba solo un 33 % de las veces.

La API no está documentada y puede cambiar sin aviso. El host
`api-fantasy.llt-services.com` es el de la temporada pasada; el de la 26/27 es
`fantasy-api.llt-services.com`.

## Desarrollo local

```bash
npm install
echo "NEXT_PUBLIC_LIGA_API_URL=https://…workers.dev" > .env.local
node scripts/calcular-proyecciones.mjs   # genera public/proyecciones.json (un par de minutos)
npm run dev
```

Para ver el sitio tal cual lo serviría GitHub Pages (con el prefijo de ruta
`/liga-fantasy-web/`), hay que compilar y servir el export:

```bash
npm run build   # genera out/
# servir out/ bajo una ruta /liga-fantasy-web/ con cualquier servidor estático
```

## Variables de entorno

| Variable                      | Qué es                                                                    |
| ------------------------------ | -------------------------------------------------------------------------- |
| `NEXT_PUBLIC_LIGA_API_URL`    | URL del Worker, sin barra final. En CI viene de la variable de repo `LIGA_API_URL`. Sin ella, la web avisa de que falta la conexión. |

## Cambiar la contraseña de acceso

Está en `components/PasswordGate.tsx` como un hash SHA-256, para que no
quede en texto plano a simple vista en el repo. Para cambiarla:

```bash
node -e "console.log(require('crypto').createHash('sha256').update('TU_NUEVA_CONTRASEÑA').digest('hex'))"
```

y pega el resultado en `PASSWORD_HASH_SHA256`.

## Pendiente / ideas para más adelante

- Avisos antes de que se abra una cláusula.
