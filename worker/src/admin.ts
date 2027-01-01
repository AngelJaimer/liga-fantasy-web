const HTML = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conectar LaLiga Fantasy</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;background:#0a0a0a;color:#eee;max-width:42rem;margin:0 auto;padding:1.5rem 1rem}
section{border:1px solid #333;border-radius:.5rem;padding:1rem;margin:1rem 0}
h1{font-size:1.4rem}h2{font-size:1.05rem;margin:0 0 .5rem}
input,select,textarea{width:100%;box-sizing:border-box;background:#000;color:#eee;border:1px solid #444;border-radius:.4rem;padding:.55rem;font:inherit}
button{background:#059669;color:#fff;border:0;border-radius:.4rem;padding:.55rem 1rem;font:inherit;font-weight:600;margin:.6rem .4rem 0 0;cursor:pointer}
button.sec{background:#333}a{color:#34d399}#msg{min-height:1.5rem;color:#fcd34d}[hidden]{display:none}
</style></head><body>
<h1>Conectar LaLiga Fantasy</h1>
<p id="msg" role="status"></p>
<section id="entrar"><h2>Clave de administración</h2>
<form id="f"><input id="clave" type="password" autocomplete="off" aria-label="Clave de administración"><button>Entrar</button></form></section>
<div id="panel" hidden>
<section><h2>Estado</h2><div id="estado"></div>
<button id="actualizar">Actualizar datos ahora</button>
<button id="desconectar" class="sec">Desconectar y borrar datos</button></section>
<section><h2>1. Entrar en LaLiga (Chrome de escritorio)</h2>
<button id="iniciar">Preparar login</button>
<div id="pasos" hidden><ol>
<li>Abre una pestaña nueva, abre las herramientas de desarrollo (F12, o Cmd+Opt+I en Mac), pestaña <b>Network</b>, y marca <b>Preserve log</b>.</li>
<li>Copia esta dirección, pégala en esa pestaña y entra con tu cuenta: <textarea id="url" rows="3" readonly aria-label="Dirección de login"></textarea></li>
<li>Al acabar, la página se queda en blanco: es lo normal. En Network, la última fila sale como <b>(canceled)</b> y empieza por <code>?state=</code>. Botón derecho, <b>Copy</b>, <b>Copy link address</b>.</li>
<li>Pégala aquí (caduca en 15 minutos): <textarea id="direccion" rows="3" aria-label="Dirección final"></textarea></li></ol>
<button id="terminar">Conectar</button></div></section>
<section><h2>2. Ligas</h2>
<p>Puedes seguir hasta 5. La primera es la principal: su mercado y sus premios se ven en la web sin clave de lectura. Los de las demás, no.</p>
<ul id="seguidas"></ul>
<button id="ligas" class="sec">Añadir una liga</button>
<div id="elegir" hidden><select id="lista" aria-label="Liga"></select><button id="usar">Seguir esta liga</button></div></section>
<section><h2>3. Saldo real de un rival (opcional)</h2>
<p>Si un rival te dice cuánto dinero tiene ahora mismo, apúntalo y a partir de hoy su saldo se seguirá casi exacto. En la app es la primera de las tres cifras de abajo, sin restar pujas. Lo verá quien tenga la clave de lectura.</p>
<select id="ligarival" aria-label="Liga del rival"></select>
<button id="rivales" class="sec">Ver rivales</button>
<div id="apuntar" hidden><select id="rival" aria-label="Rival"></select>
<input id="saldo" inputmode="text" autocomplete="off" placeholder="164.250.300" aria-label="Saldo en euros">
<button id="guardar">Guardar saldo</button><button id="olvidar" class="sec">Borrar el apuntado</button></div></section>
<section><h2>4. Avisos en el móvil (Telegram)</h2>
<p>Un mensaje unos 5 minutos antes de que se abra la cláusula de un rival, solo si te llega el saldo y se espera ganar dinero en 7 días. También antes de que se abra la de un jugador tuyo que a un rival le convenga pagar, para que lo blindes.</p>
<p>Y, más o menos una hora antes de cada jornada, los onces oficiales del primer partido: quién de los tuyos sale y qué cambiar.</p>
<ol><li>En Telegram, abre <b>@BotFather</b>, envía <code>/newbot</code> y sigue los pasos. Te dará un token.</li>
<li>Abre tu bot nuevo y pulsa <b>Iniciar</b>.</li>
<li>Pega aquí el token: <input id="token" type="password" autocomplete="off" aria-label="Token de Telegram"></li></ol>
<button id="avisos">Activar avisos</button><button id="probaronces" class="sec">Probar aviso de onces</button><button id="sinavisos" class="sec">Quitar avisos</button></section>
<section><h2>5. Compartir una liga con un enlace</h2>
<p>Quien juega en tu liga la ve desde el móvil sin conectar su cuenta: solo abre el enlace y elige su equipo. No ve tu saldo real, tus pujas ni tus ofertas, pero sí los mismos consejos que tú. El enlace vale para todos y se puede reenviar: si se escapa, cámbialo y el anterior deja de funcionar.</p>
<ul id="compartidas"></ul></section>
<section><h2>6. Amigos con su propia cuenta (beta)</h2>
<p>Para quien quiera su saldo exacto, sus ofertas, los avisos o sus otras ligas. Cada amigo conecta su propia cuenta de LaLiga y solo ve sus ligas. El enlace vale una vez y caduca en 14 días. Tus avisos de Telegram tienen que estar activados para que ellos puedan usar tu bot.</p>
<ul id="amigos"></ul>
<input id="nombre" autocomplete="off" maxlength="40" placeholder="Nombre" aria-label="Nombre del amigo">
<button id="invitar">Crear invitación</button>
<div id="invitacion" hidden><p>Mándale este enlace solo a esa persona. No se volverá a enseñar.</p><textarea id="enlace" rows="3" readonly aria-label="Enlace de invitación"></textarea><button id="copiar" class="sec">Copiar enlace</button></div></section>
</div>
<script>
let seguidas=[];const $=id=>document.getElementById(id);let clave="";
const decir=t=>{$("msg").textContent=t};
async function api(ruta,cuerpo){
  const r=await fetch("/admin/"+ruta,{method:"POST",headers:{Authorization:"Bearer "+clave,"Content-Type":"application/json"},body:JSON.stringify(cuerpo||{})});
  const j=await r.json();if(!r.ok)throw new Error(j.error||"Error "+r.status);return j.datos}
const cuando=t=>t?new Date(t).toLocaleString("es-ES"):"nunca";
async function pintar(){const e=await api("estado");$("estado").textContent=
  (e.conectado?"Cuenta conectada":e.loginCaducado?"La sesión caducó: vuelve a entrar":"Sin conectar")+
  (e.ligas.length?"":" · Liga: sin elegir")+
  (e.enPausaHasta?" · En pausa hasta "+cuando(e.enPausaHasta):"")+(e.ultimoError?" · Último error: "+e.ultimoError:"")+
  " · Avisos: "+(e.avisos?"activados para "+e.avisos:"sin activar")+(e.ultimoFalloAviso?" · Fallo al avisar: "+e.ultimoFalloAviso:"");
  seguidas=e.ligas;const antes=$("ligarival").value;
  $("ligarival").replaceChildren(...seguidas.map(l=>new Option(l.nombre,l.id)));$("ligarival").hidden=seguidas.length<2;
  if(seguidas.some(l=>l.id===antes))$("ligarival").value=antes;
  $("seguidas").replaceChildren(...seguidas.map((l,i)=>{const li=document.createElement("li");
    li.append(l.nombre+(i?"":" (principal)")+" · datos: "+cuando(l.ultimaActualizacion)+(l.ultimoError?" · error: "+l.ultimoError:"")+" ");
    if(i||seguidas.length===1){const b=document.createElement("button");b.className="sec";b.textContent="Quitar";
      b.onclick=async()=>{if(!confirm("¿Dejar de seguir "+l.nombre+" y borrar sus datos guardados?"))return;b.disabled=true;
        try{await api("liga/quitar",{id:l.id});decir("Liga quitada.")}catch(e){decir(e.message)}pintar().then(pintarEnlaces).catch(()=>{})};li.append(b)}
    return li}))}
async function pintarEnlaces(){const enlaces=await api("enlaces");
  $("compartidas").replaceChildren(...seguidas.map(l=>{const li=document.createElement("li");const url=enlaces[l.id];
    li.append(l.nombre+" · "+(url?"compartida ":"sin compartir "));
    const boton=(texto,hecho,fn)=>{const b=document.createElement("button");b.className="sec";b.textContent=texto;
      b.onclick=async()=>{b.disabled=true;try{await fn();decir(hecho)}catch(e){decir(e.message)}pintarEnlaces().catch(()=>{})};li.append(b)};
    if(!url)boton("Crear enlace","Enlace creado. Cópialo y pásalo a tu liga.",()=>api("compartir",{liga:l.id}));
    else{boton("Copiar","Enlace copiado.",()=>navigator.clipboard.writeText(url));
      boton("Cambiar","Enlace nuevo: el anterior ya no vale.",async()=>{if(!confirm("¿Crear otro enlace? Quien use el actual dejará de entrar."))throw new Error("Sin cambios.");await api("compartir",{liga:l.id,nuevo:"si"})});
      boton("Dejar de compartir","Ya no se comparte.",()=>api("compartir/quitar",{liga:l.id}))}
    return li}))}
async function pintarAmigos(){const l=await api("amigos");
  $("amigos").replaceChildren(...l.map(a=>{const li=document.createElement("li");
    li.append(a.nombre+" · "+(!a.aceptada?"invitación sin usar":a.conectado?"conectado, datos: "+cuando(a.ultimaActualizacion):"sin conectar a LaLiga")+" ");
    const b=document.createElement("button");b.className="sec";b.textContent="Quitar";
    b.onclick=async()=>{if(!confirm("¿Quitar a "+a.nombre+" y borrar todo lo guardado de su cuenta?"))return;b.disabled=true;
      try{await api("amigos/quitar",{id:a.id});decir("Quitado.")}catch(e){decir(e.message)}pintarAmigos().catch(()=>{})};li.append(b);return li}))}
async function actualizarTodas(){const fallos=[];for(const l of seguidas){try{await api("actualizar",{liga:l.id})}catch(e){fallos.push(l.nombre+": "+e.message)}}
  if(!seguidas.length)throw new Error("Falta elegir una liga.");if(fallos.length)throw new Error(fallos.join(" · "))}
const accion=(id,fn)=>$(id).addEventListener("click",async()=>{$(id).disabled=true;decir("Un momento…");
  try{decir(await fn()||"")}catch(e){decir(e.message)}finally{$(id).disabled=false;pintar().then(pintarEnlaces).catch(()=>{})}});
$("f").addEventListener("submit",async ev=>{ev.preventDefault();clave=$("clave").value;
  try{await pintar();$("entrar").hidden=true;$("panel").hidden=false;decir("");pintarEnlaces().catch(e=>decir(e.message));pintarAmigos().catch(e=>decir(e.message))}catch(e){decir(e.message)}});
accion("iniciar",async()=>{$("url").value=(await api("login/iniciar")).url;$("pasos").hidden=false});
async function verLigas(){const l=(await api("ligas")).filter(x=>!seguidas.some(s=>s.id===x.id));$("lista").replaceChildren(...l.map(x=>new Option(x.nombre,x.id)));$("elegir").hidden=!l.length;return l.length?"Elige la liga.":seguidas.length?"Ya sigues todas tus ligas.":"Esta cuenta no tiene ligas."}
accion("terminar",async()=>{await api("login/terminar",{direccion:$("direccion").value});$("direccion").value="";$("pasos").hidden=true;return verLigas()});
accion("ligas",verLigas);
accion("usar",async()=>{const id=$("lista").value;await api("liga",{id});$("elegir").hidden=true;await api("actualizar",{liga:id});return "Listo: datos de la liga descargados."});
accion("actualizar",async()=>{await actualizarTodas();return "Datos actualizados."});
async function verRivales(){const antes=$("rival").value;const l=await api("rivales",{liga:$("ligarival").value});
  $("rival").replaceChildren(...l.map(r=>new Option(r.nombre+(r.partida?" · "+r.partida.saldo.toLocaleString("es-ES")+" € el "+cuando(r.partida.en):""),r.id)));
  if(antes)$("rival").value=antes;$("apuntar").hidden=false;return l.length?"Elige un rival.":"Primero actualiza los datos."}
accion("rivales",verRivales);
$("ligarival").addEventListener("change",()=>{$("apuntar").hidden=true});
// Se actualiza antes para que las subidas de cláusula ya hechas no se cuenten después.
accion("guardar",async()=>{if(!$("saldo").value.trim())throw new Error("Falta el saldo.");
  const liga=$("ligarival").value;await api("actualizar",{liga});await api("saldo",{liga,id:$("rival").value,saldo:$("saldo").value});
  $("saldo").value="";await verRivales();await api("actualizar",{liga});return "Guardado. Comprueba la cifra en la lista."});
accion("olvidar",async()=>{const liga=$("ligarival").value;await api("saldo",{liga,id:$("rival").value,saldo:""});await verRivales();await api("actualizar",{liga});return "Borrado."});
accion("avisos",async()=>{if(!$("token").value.trim())throw new Error("Falta el token.");
  const a=await api("avisos",{token:$("token").value});$("token").value="";return "Avisos activados para "+a.nombre+". Mira Telegram: tiene que haberte llegado un mensaje."});
accion("probaronces",async()=>{const r=await api("probar-onces");
  return (r.fallos.length?"Mensaje enviado, pero no se pudo leer "+r.fallos.join(" ni ")+".":"Funciona: mira Telegram. Páginas leídas: "+r.leidos+" de "+r.clubes+".")+" Onces confirmados: "+r.confirmados+"."});
accion("sinavisos",async()=>{await api("avisos",{token:""});return "Avisos quitados."});
accion("invitar",async()=>{const nombre=$("nombre").value.trim();if(!nombre)throw new Error("Falta el nombre.");
  $("enlace").value=(await api("amigos/invitar",{nombre})).url;$("nombre").value="";$("invitacion").hidden=false;await pintarAmigos();return "Invitación creada para "+nombre+"."});
accion("copiar",async()=>{await navigator.clipboard.writeText($("enlace").value);return "Enlace copiado."});
accion("desconectar",async()=>{if(!confirm("¿Borrar la sesión y los datos guardados?"))return;await api("desconectar");return "Desconectado."});
</script></body></html>`;

export function PAGINA_ADMIN(): Response {
  return new Response(HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}
