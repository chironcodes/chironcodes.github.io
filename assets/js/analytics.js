// Envia visitas e cliques em links externos para o Worker (pasta worker/).
(() => {
  const endpoint = document.currentScript.dataset.endpoint;
  const query = new URLSearchParams(location.search);
  let utm = {};
  for (const key of ["utm_source", "utm_medium", "utm_campaign"]) if (query.get(key)) utm[key] = query.get(key);
  // Guarda a campanha só até a aba fechar, para ligar os cliques à origem.
  try {
    if (Object.keys(utm).length) sessionStorage.setItem("utm", JSON.stringify(utm));
    else if (document.referrer.startsWith(location.origin)) utm = JSON.parse(sessionStorage.getItem("utm")) || {};
  } catch {}

  let referrer = null;
  try {
    const host = new URL(document.referrer).hostname;
    if (host !== location.hostname) referrer = host;
  } catch {}

  const send = (type, target) =>
    navigator.sendBeacon(endpoint, JSON.stringify({ type, target, path: location.pathname, referrer, ...utm }));

  send("visit");
  const onClick = (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.button > 1 || link.origin === location.origin) return;
    send("click", link.protocol === "mailto:" ? "email" : (link.title || link.hostname).toLowerCase());
  };
  addEventListener("click", onClick);
  addEventListener("auxclick", onClick);
})();
