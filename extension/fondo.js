// El login de la app de LaLiga acaba en una dirección authredirect://… que un navegador no
// sabe abrir. Aquí se recoge y se lleva a la web, que la cambia por la sesión. La dirección
// solo sirve una vez, y solo a quien empezó ese login. No se guarda ni se envía nada más.
const WEB = "https://angeljaimer.github.io/liga-fantasy-web/cuenta";

chrome.webRequest.onHeadersReceived.addListener(
  ({ tabId, responseHeaders = [] }) => {
    const destino = responseHeaders.find((h) => h.name.toLowerCase() === "location")?.value;
    if (tabId < 0 || !destino?.startsWith("authredirect://com.lfp.laligafantasy")) return;
    chrome.tabs.update(tabId, { url: `${WEB}#login=${encodeURIComponent(destino)}` });
  },
  { urls: ["https://login.laliga.es/*"], types: ["main_frame"] },
  ["responseHeaders"]
);
