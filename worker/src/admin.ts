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
<section><h2>2. Elegir liga</h2><button id="ligas" class="sec">Ver mis ligas</button>
<div id="elegir" hidden><select id="lista" aria-label="Liga"></select><button id="usar">Usar esta liga</button></div></section>
<section><h2>3. Saldo real de un rival (opcional)</h2>
<p>Si un rival te dice cuánto dinero tiene ahora mismo, apúntalo y a partir de hoy su saldo se seguirá casi exacto. En la app es la primera de las tres cifras de abajo, sin restar pujas. Lo verá quien tenga la clave de lectura.</p>
<button id="rivales" class="sec">Ver rivales</button>
<div id="apuntar" hidden><select id="rival" aria-label="Rival"></select>
<input id="saldo" inputmode="text" autocomplete="off" placeholder="164.250.300" aria-label="Saldo en euros">
<button id="guardar">Guardar saldo</button><button id="olvidar" class="sec">Borrar el apuntado</button></div></section>
<section><h2>4. Avisos de robos en el móvil (Telegram)</h2>
<p>Un mensaje unos 5 minutos antes de que se abra la cláusula de un rival, solo si te llega el saldo y se espera ganar dinero en 7 días.</p>
<ol><li>En Telegram, abre <b>@BotFather</b>, envía <code>/newbot</code> y sigue los pasos. Te dará un token.</li>
<li>Abre tu bot nuevo y pulsa <b>Iniciar</b>.</li>
<li>Pega aquí el token: <input id="token" type="password" autocomplete="off" aria-label="Token de Telegram"></li></ol>
<button id="avisos">Activar avisos</button><button id="sinavisos" class="sec">Quitar avisos</button></section>
</div>
<script>
const $=id=>document.getElementById(id);let clave="";
const decir=t=>{$("msg").textContent=t};
async function api(ruta,cuerpo){
  const r=await fetch("/admin/"+ruta,{method:"POST",headers:{Authorization:"Bearer "+clave,"Content-Type":"application/json"},body:JSON.stringify(cuerpo||{})});
  const j=await r.json();if(!r.ok)throw new Error(j.error||"Error "+r.status);return j.datos}
const cuando=t=>t?new Date(t).toLocaleString("es-ES"):"nunca";
async function pintar(){const e=await api("estado");$("estado").textContent=
  (e.conectado?"Cuenta conectada":e.loginCaducado?"La sesión caducó: vuelve a entrar":"Sin conectar")+
  " · Liga: "+(e.liga?e.liga.nombre:"sin elegir")+" · Últimos datos: "+cuando(e.ultimaActualizacion)+
  (e.enPausaHasta?" · En pausa hasta "+cuando(e.enPausaHasta):"")+(e.ultimoError?" · Último error: "+e.ultimoError:"")+
  " · Avisos: "+(e.avisos?"activados para "+e.avisos:"sin activar")+(e.ultimoFalloAviso?" · Fallo al avisar: "+e.ultimoFalloAviso:"")}
const accion=(id,fn)=>$(id).addEventListener("click",async()=>{$(id).disabled=true;decir("Un momento…");
  try{decir(await fn()||"")}catch(e){decir(e.message)}finally{$(id).disabled=false;pintar().catch(()=>{})}});
$("f").addEventListener("submit",async ev=>{ev.preventDefault();clave=$("clave").value;
  try{await pintar();$("entrar").hidden=true;$("panel").hidden=false;decir("")}catch(e){decir(e.message)}});
accion("iniciar",async()=>{$("url").value=(await api("login/iniciar")).url;$("pasos").hidden=false});
async function verLigas(){const l=await api("ligas");$("lista").replaceChildren(...l.map(x=>new Option(x.nombre,x.id)));$("elegir").hidden=false;return l.length?"Elige tu liga.":"Esta cuenta no tiene ligas."}
accion("terminar",async()=>{await api("login/terminar",{direccion:$("direccion").value});$("direccion").value="";$("pasos").hidden=true;return verLigas()});
accion("ligas",verLigas);
accion("usar",async()=>{await api("liga",{id:$("lista").value});await api("actualizar");return "Listo: datos de la liga descargados."});
accion("actualizar",async()=>{await api("actualizar");return "Datos actualizados."});
async function verRivales(){const antes=$("rival").value;const l=await api("rivales");
  $("rival").replaceChildren(...l.map(r=>new Option(r.nombre+(r.partida?" · "+r.partida.saldo.toLocaleString("es-ES")+" € el "+cuando(r.partida.en):""),r.id)));
  if(antes)$("rival").value=antes;$("apuntar").hidden=false;return l.length?"Elige un rival.":"Primero actualiza los datos."}
accion("rivales",verRivales);
// Se actualiza antes para que las subidas de cláusula ya hechas no se cuenten después.
accion("guardar",async()=>{if(!$("saldo").value.trim())throw new Error("Falta el saldo.");
  await api("actualizar");await api("saldo",{id:$("rival").value,saldo:$("saldo").value});
  $("saldo").value="";await verRivales();await api("actualizar");return "Guardado. Comprueba la cifra en la lista."});
accion("olvidar",async()=>{await api("saldo",{id:$("rival").value,saldo:""});await verRivales();await api("actualizar");return "Borrado."});
accion("avisos",async()=>{if(!$("token").value.trim())throw new Error("Falta el token.");
  const a=await api("avisos",{token:$("token").value});$("token").value="";return "Avisos activados para "+a.nombre+". Mira Telegram: tiene que haberte llegado un mensaje."});
accion("sinavisos",async()=>{await api("avisos",{token:""});return "Avisos quitados."});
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
