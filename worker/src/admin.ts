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
<section><h2>Prueba: histórico de operaciones</h2>
<p>Mira cómo responde LaLiga al pedir tu histórico. No cambia nada, y el resultado no lleva claves ni nombres de mánagers.</p>
<button id="historico" class="sec">Probar histórico</button>
<textarea id="resultado" rows="8" readonly hidden aria-label="Resultado de la prueba"></textarea></section>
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
  (e.enPausaHasta?" · En pausa hasta "+cuando(e.enPausaHasta):"")+(e.ultimoError?" · Último error: "+e.ultimoError:"")}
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
accion("historico",async()=>{$("resultado").value=await api("historico");$("resultado").hidden=false;return "Copia el resultado de abajo."});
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
