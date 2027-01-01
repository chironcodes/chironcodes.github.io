const MAX_BODY = 4096;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|axios|^$/i;

const text = (v, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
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
});

export function parseEvent(raw) {
  let e;
  try {
    e = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!e || !["visit", "click"].includes(e.type)) return null;
  const path = text(e.path);
  if (!path?.startsWith("/")) return null;
  const target = e.type === "click" ? text(e.target) : null;
  if (e.type === "click" && !target) return null;
  return {
    type: e.type,
    path,
    target,
    utm_source: text(e.utm_source, 100)?.toLowerCase() ?? null,
    utm_medium: text(e.utm_medium, 100)?.toLowerCase() ?? null,
    utm_campaign: text(e.utm_campaign, 100)?.toLowerCase() ?? null,
    referrer: text(e.referrer),
  };
}

export async function collect(request, env) {
  const reply = (status) => new Response(null, { status });
  if (request.method !== "POST") return reply(405);
  if (!env.ALLOWED_ORIGINS.split(",").includes(request.headers.get("Origin"))) return reply(403);

  const agent = request.headers.get("User-Agent") ?? "";
  if (BOT.test(agent)) return reply(204);

  const ip = request.headers.get("CF-Connecting-IP");
  if (!(await env.LIMITER.limit({ key: ip ?? "sem-ip" })).success) return reply(429);

  if (Number(request.headers.get("Content-Length")) > MAX_BODY) return reply(413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413);
  const event = parseEvent(raw);
  if (!event) return reply(400);

  const cf = request.cf ?? {};
  const row = {
    ...event,
    ip,
    country: cf.country ?? null,
    region: cf.region ?? null,
    city: cf.city ?? null,
    isp: cf.asOrganization ?? null,
    ...parseAgent(agent),
  };
  const columns = Object.keys(row);
  await env.DB.prepare(`INSERT INTO events (${columns}) VALUES (${columns.map(() => "?")})`)
    .bind(...Object.values(row))
    .run();
  return reply(204);
}
