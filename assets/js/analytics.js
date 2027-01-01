// Envia visitas, cliques em links externos e tempo de página para o Worker (pasta worker/).
(() => {
  const endpoint = document.currentScript.dataset.endpoint;
  const query = new URLSearchParams(location.search);
  const send = (data) => navigator.sendBeacon(endpoint, JSON.stringify(data));
  const stored = (storage, key) => {
    try {
      return JSON.parse(window[storage].getItem(key));
    } catch {}
  };
  const store = (storage, key, value) => {
    try {
      window[storage].setItem(key, JSON.stringify(value));
    } catch {}
  };

  // Visita: dura até fechar a aba e guarda a campanha, para ligar os cliques à origem.
  let session = stored("sessionStorage", "stats");
  if (!session) {
    const visitor = stored("localStorage", "stats") || { id: crypto.randomUUID(), visits: 0 };
    visitor.visits++;
    store("localStorage", "stats", visitor);
    session = { session: crypto.randomUUID(), visitor: visitor.id, visit_number: visitor.visits };
  }
  const utm = {};
  for (const key of ["source", "medium", "campaign", "content"]) {
    const value = query.get(`utm_${key}`);
    if (value) utm[`utm_${key}`] = value;
  }
  const ad = query.has("fbclid") ? "meta" : query.has("gclid") ? "google" : null;
  if (Object.keys(utm).length || ad) session.origin = { ...utm, ad_click: ad };
  store("sessionStorage", "stats", session);

  const { origin, ...ids } = session;
  const base = { ...ids, ...origin, view: crypto.randomUUID(), path: location.pathname, webdriver: navigator.webdriver === true };
  try {
    const from = new URL(document.referrer);
    if (from.hostname !== location.hostname) {
      base.referrer = from.hostname;
      base.referrer_url = from.origin + from.pathname;
    }
  } catch {}

  const visit = {
    ...base,
    type: "visit",
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: `${screen.width}x${screen.height}`,
    theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  };
  let sent = false;
  const sendVisit = (details) => {
    if (!sent) send({ ...visit, ...details });
    sent = true;
  };
  // Só navegadores baseados no Chrome informam modelo e versão exata; não espera mais que 300 ms.
  setTimeout(sendVisit, 300);
  Promise.resolve(navigator.userAgentData?.getHighEntropyValues(["model", "platformVersion", "uaFullVersion"]))
    .then((d) => sendVisit(d && { model: d.model, os_version: d.platformVersion, browser_version: d.uaFullVersion }))
    .catch(() => sendVisit());

  const onClick = (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.button > 1 || link.origin === location.origin) return;
    sendVisit();
    send({ ...base, type: "click", target: link.protocol === "mailto:" ? "email" : (link.title || link.hostname).toLowerCase() });
  };
  addEventListener("click", onClick);
  addEventListener("auxclick", onClick);

  let error = null;
  addEventListener("error", (event) => (error ??= event.message || null));
  addEventListener("unhandledrejection", (event) => (error ??= String(event.reason)));

  let scroll = 0;
  const onScroll = () => {
    const seen = ((scrollY + innerHeight) / document.documentElement.scrollHeight) * 100;
    scroll = Math.max(scroll, Math.min(100, Math.round(seen)));
  };
  addEventListener("scroll", onScroll, { passive: true });

  let visibleMs = 0;
  let since = document.hidden ? null : performance.now();
  const onLeave = () => {
    if (since === null) return;
    visibleMs += performance.now() - since;
    since = null;
    onScroll();
    sendVisit();
    const load = performance.getEntriesByType("navigation")[0]?.loadEventEnd;
    send({ type: "leave", view: base.view, seconds: Math.round(visibleMs / 1000), scroll, load_ms: Math.round(load) || null, error });
  };
  addEventListener("visibilitychange", () => (document.hidden ? onLeave() : (since ??= performance.now())));
  addEventListener("pagehide", onLeave);
  addEventListener("pageshow", () => (since ??= performance.now()));
})();
