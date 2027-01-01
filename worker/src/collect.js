const MAX_BODY = 4096;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|axios|^$/i;

const text = (v, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const match = (v, pattern) => (typeof v === "string" && pattern.test(v) ? v : null);
const int = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : null);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const version = (ua, pattern) => ua.match(pattern)?.[1].replaceAll("_", ".") ?? null;
const first = (ua, rules) => rules.find(([re]) => re.test(ua))?.[1] ?? "Outro";

export const parseAgent = (ua) => ({
  browser: first(ua, [
    [/Instagram/, "Instagram (app)"],
    [/LinkedInApp/, "LinkedIn (app)"],
    [/FBAN|FBAV/, "Facebook (app)"],
    [/Edg/, "Edge"],
    [/OPR\//, "Opera"],
    [/SamsungBrowser/, "Samsung Internet"],
    [/Firefox|FxiOS/, "Firefox"],
    [/Chrome|CriOS/, "Chrome"],
    [/Safari/, "Safari"],
  ]),
  os: first(ua, [
    [/iPhone|iPad|iPod/, "iOS"],
    [/Android/, "Android"],
    [/Windows/, "Windows"],
    [/Mac OS X/, "macOS"],
    [/Linux|X11/, "Linux"],
  ]),
  device: /iPad|Tablet/.test(ua) ? "Tablet" : /Mobi|iPhone|Android/.test(ua) ? "Celular" : "Desktop",
  browser_version: version(ua, /(?:Instagram|LinkedInApp|FBAV|Edg\w*|OPR|SamsungBrowser|Firefox|FxiOS|CriOS)[/ ]\[?([\d.]+)/) ??
    version(ua, /(?:Chrome|Version)\/([\d.]+)/),
  os_version: version(ua, /(?:OS|Android|Windows NT|Mac OS X) (\d[\d._]*)/),
});

export function versions(event, parsed) {
  const hinted = event.os_version;
  return {
    // Dentro de um app, o navegador informa a versão do Chrome, não a do app.
    browser_version: (parsed.browser.endsWith("(app)") ? parsed.browser_version : event.browser_version) ?? parsed.browser_version,
    // O Windows 11 se apresenta como versão 13 ou maior.
    os_version: hinted && parsed.os === "Windows" ? (parseInt(hinted) >= 13 ? "11" : "10") : (hinted ?? parsed.os_version),
  };
}

export function parseEvent(raw) {
  let e;
  try {
    e = JSON.parse(raw);
  } catch {
    return null;
  }
  const view = match(e?.view, UUID);
  if (e?.type === "leave") {
    if (!view) return null;
    return { type: "leave", view, seconds: int(e.seconds, 86400) ?? 0, scroll: int(e.scroll, 100) ?? 0, load_ms: int(e.load_ms, 600000), error: text(e.error) };
  }
  if (!["visit", "click"].includes(e?.type)) return null;
  const path = text(e.path);
  if (!path?.startsWith("/")) return null;
  const target = e.type === "click" ? text(e.target) : null;
  if (e.type === "click" && !target) return null;
  const utm = (key) => text(e[key], 100)?.toLowerCase() ?? null;
  return {
    type: e.type,
    path,
    target,
    view,
    session: match(e.session, UUID),
    visitor: match(e.visitor, UUID),
    visit_number: int(e.visit_number, 1e6),
    utm_source: utm("utm_source"),
    utm_medium: utm("utm_medium"),
    utm_campaign: utm("utm_campaign"),
    utm_content: utm("utm_content"),
    ad_click: match(e.ad_click, /^(meta|google)$/),
    referrer: text(e.referrer),
    referrer_url: text(e.referrer_url)?.split(/[?#]/)[0] ?? null,
    language: match(e.language, /^[a-z]{2,3}(-[a-z\d]{2,8})*$/i),
    timezone: match(e.timezone, /^[\w+\-/]{2,50}$/),
    screen: match(e.screen, /^\d{2,5}x\d{2,5}$/),
    theme: match(e.theme, /^(light|dark)$/),
    model: text(e.model, 60),
    browser_version: match(e.browser_version, /^[\d.]{1,30}$/),
    os_version: match(e.os_version, /^[\d.]{1,30}$/),
    webdriver: e.webdriver === true ? 1 : 0,
  };
}

export async function collect(request, env) {
  const reply = (status) => new Response(null, { status });
  if (request.method !== "POST") return reply(405);
  if (!env.ALLOWED_ORIGINS.split(",").includes(request.headers.get("Origin"))) return reply(403);

  const agent = request.headers.get("User-Agent") ?? "";

  const ip = request.headers.get("CF-Connecting-IP");
  if (!(await env.LIMITER.limit({ key: ip ?? "sem-ip" })).success) return reply(429);

  if (Number(request.headers.get("Content-Length")) > MAX_BODY) return reply(413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413);
  const event = parseEvent(raw);
  if (!event) return reply(400);

  if (event.type === "leave") {
    // Pode chegar mais de uma vez (troca de aba): vale o maior valor. O filtro por ts usa o índice.
    await env.DB.prepare(
      `UPDATE events SET seconds = MAX(COALESCE(seconds, 0), ?2), scroll = MAX(COALESCE(scroll, 0), ?3),
       load_ms = COALESCE(load_ms, ?4), error = COALESCE(error, ?5)
       WHERE view = ?1 AND type = 'visit' AND ts > datetime('now', '-1 day')`,
    )
      .bind(event.view, event.seconds, event.scroll, event.load_ms, event.error)
      .run();
    return reply(204);
  }

  if (BOT.test(agent)) return reply(204);

  const cf = request.cf ?? {};
  const parsed = parseAgent(agent);
  const number = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
  const row = {
    ...parsed,
    ...event,
    ...versions(event, parsed),
    ip,
    country: cf.country ?? null,
    region: cf.region ?? null,
    city: cf.city ?? null,
    isp: cf.asOrganization ?? null,
    asn: number(cf.asn),
    postal_code: cf.postalCode ?? null,
    latitude: number(cf.latitude),
    longitude: number(cf.longitude),
  };
  const columns = Object.keys(row);
  await env.DB.prepare(`INSERT INTO events (${columns}) VALUES (${columns.map(() => "?")})`)
    .bind(...Object.values(row))
    .run();
  return reply(204);
}
