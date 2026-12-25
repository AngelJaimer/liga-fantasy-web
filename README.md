# Liga Fantasy 2026/27

Web para la liga fantasy del grupo: premios acumulados (calculados con los
resultados reales de cada jornada), el mercado real de la liga y un buscador de robos con
las plantillas y cláusulas reales de los rivales.

**En vivo:** https://angeljaimer.github.io/liga-fantasy-web/ (pide la
contraseña del grupo).

## Cómo funciona

Es un sitio estático (Next.js con `output: "export"`, publicado en GitHub
Pages) más un Worker de Cloudflare que lee LaLiga Fantasy.

- **`/`**: el Worker calcula los premios con los resultados de cada jornada y
  las reglas de la hoja «Reglas» (los importes están en
  `worker/src/premios.ts`). Del Google Sheet solo se lee quién ha pagado, vía
  su export CSV público (`gviz`), así que tiene que seguir compartido como
  "cualquiera con el enlace: lector".
- **La liga se elige en la cabecera** y vale para todas las páginas
  (`lib/LigaProvider.tsx`). Los premios en euros son solo de la principal: en las
  demás, `/` enseña las jornadas ganadas.
- **`/mercado`**: los jugadores que hay ahora en el mercado de la liga, con una
  estimación de puja rentable. Lo ve todo el grupo, sin clave: el Worker solo
  publica jugador, precio y cierre, sin nombres de mánagers ni pujas.
- **`/liga`**: buscador de robos, cuenta atrás de cláusulas, saldo estimado de los
  rivales (`worker/src/saldos.ts` y `worker/src/estimacion.ts`), valor del equipo con
  la deuda que permite (20 %) y clasificación.
  Pide la clave de lectura del Worker.
- **`/inteligencia`** (Liga Intelligence, beta): qué hacer ahora con tu equipo.
  Cláusulas que conviene subir, a quién vender, por quién pujar (solo a LaLiga),
  a quién robar y a quién fichar, y el riesgo de perder dinero si no vendes, según valor, rendimiento, próximo rival y saldo. Las reglas están en
  `lib/inteligencia.ts`. Pide la clave de lectura, porque enseña tu saldo.
- **Un gate de contraseña** (`components/PasswordGate.tsx`) protege todo el
  sitio — no es seguridad real (el sitio es estático y público, cualquiera
  con paciencia podría sacar el hash del JS servido), solo un filtro para
  que no entre cualquiera que se tropiece con el enlace.

## Conexión con la API de LaLiga Fantasy (`/liga`)

`/liga` muestra la liga real: qué jugadores de los rivales compensa robar, la
cuenta atrás de las cláusulas bloqueadas y la clasificación. Tiene dos piezas:

- **Un Worker de Cloudflare** (`worker/`, con su propio
  [README](worker/README.md)) que guarda la sesión de LaLiga, la renueva solo y
  descarga plantillas y mercado cada 30 minutos. Es de solo lectura: no puede pujar ni
  pagar cláusulas. Los datos de `/liga` se piden con una clave de lectura que se comprueba
  en el servidor, no con la contraseña de la web.
- **`scripts/calcular-proyecciones.mjs`**, que corre en el workflow diario, baja
  de la API pública (sin login) el histórico de valor de cada jugador y genera
  `public/proyecciones.json`.

- **`scripts/calcular-partidos.mjs`** genera `public/partidos.json` (próximos
  rivales y rendimiento). La fórmula de puntos esperados y cómo se probó están
  en la cabecera del script.

**A quién blindar:** cada mánager tiene 2 blindajes por jornada, gratis, que valen también en
negativo pero no durante los 14 días de bloqueo. Van a quienes más se perdería de aquí a que
vuelvan, y se intenta que acaben cuando las cláusulas ya están cerradas (`lib/blindajes.ts`).

**Cuánto arriesgar:** tres estilos (`lib/estilos.ts`). El prudente no se endeuda y busca titulares
con partido asequible; el equilibrado se endeuda hasta lo que cubrirían los suplentes; el agresivo
usa toda la deuda y vende con la última oferta antes de la jornada. La web dice cuál conviene
comparando lo que daría endeudarse con lo que se perdería si los rivales con dinero se llevan a
los que quedan sin blindaje: en negativo no se pueden subir cláusulas. Por eso en negativo no
recomienda subir ninguna: usa un blindaje si sobra, y si no, dice cuáles subir al volver a cero.

**Quién va a ser titular:** las alineaciones probables de FútbolFantasy. Las lee
`.github/workflows/alineaciones.yml` cada media hora si el partido está cerca, y si no una o varias
veces al día, y las guarda en la rama `datos`, que la web lee directamente sin volver a publicarse.
Los jugadores se emparejan por su valor y sus puntos exactos (`scripts/alineaciones.mjs`).

**Cuándo aceptar una oferta:** LaLiga ofrece cada día al azar entre un 10 % menos y un 10 % más
del valor (medido en 727 ventas). Se acepta si supera lo que cabe esperar de las que quedan por
llegar: un 3,9 % más del valor con tres por delante, menos si el jugador baja o si hay que salir
del negativo antes de la jornada (`lib/ventas.ts`).

**Cuándo fijar una cláusula:** si es igual que el valor del jugador, baja con él. Liga Intelligence
avisa de los tuyos que probablemente bajen en 7 días, porque subirla 1 € la deja donde está. En
negativo no se puede.

**Lo que cuesta un jugador aún bloqueado:** su cláusula nunca está por debajo de su valor, así
que el margen se calcula con lo que se espera que cueste el día que se abra.

**Cómo se calcula la probabilidad de recuperar una cláusula:** se agrupan todos
los casos de la temporada por el último cambio diario de valor y se mira en qué
fracción el valor alcanzó el precio de la cláusula en los 7 o 14 días
siguientes. Es una estimación propia: no sabe de lesiones, partidos ni
traspasos. Cada ejecución la valida entrenando con lo antiguo y midiendo el
error en los 15 días más recientes (`validacion` en el JSON). El 24/12/2026 el
error (Brier) a 14 días fue 0,10 frente a 0,17 sin modelo, y a 7 días 0,06 frente
a 0,12. Es algo optimista en las
probabilidades bajas.

La **puja rentable** de `/mercado` sale del mismo modelo: es el precio que el
valor llegó a alcanzar en 14 días en la mitad de los casos parecidos.

La API no está documentada y puede cambiar sin aviso. El host
`api-fantasy.llt-services.com` es el de la temporada pasada; el de la 26/27 es
`fantasy-api.llt-services.com`.

## Desarrollo local

```bash
npm install
cp .env.local.example .env.local   # y rellena NEXT_PUBLIC_GOOGLE_SHEET_ID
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
| `NEXT_PUBLIC_GOOGLE_SHEET_ID` | ID del Google Sheet de la liga (la parte de la URL entre `/d/` y `/edit`). Es pública a propósito: el sitio es estático y la lee desde el navegador, y el Sheet ya es visible por enlace de todas formas. |
| `NEXT_PUBLIC_LIGA_API_URL`    | URL del Worker, sin barra final. En CI viene de la variable de repo `LIGA_API_URL`. Sin ella, `/liga` avisa de que falta la conexión. |

En CI (GitHub Actions) el ID del Sheet viene de la variable de repo `GOOGLE_SHEET_ID`
(`gh variable set GOOGLE_SHEET_ID --body "..."`), no de un secret — mismo
motivo, no es un dato sensible.

## Cambiar la contraseña de acceso

Está en `components/PasswordGate.tsx` como un hash SHA-256, para que no
quede en texto plano a simple vista en el repo. Para cambiarla:

```bash
node -e "console.log(require('crypto').createHash('sha256').update('TU_NUEVA_CONTRASEÑA').digest('hex'))"
```

y pega el resultado en `PASSWORD_HASH_SHA256`.

## Pendiente / ideas para más adelante

- Avisos antes de que se abra una cláusula.
