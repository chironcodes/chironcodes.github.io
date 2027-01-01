const esc = (v) => String(v ?? "—").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PERIODS = [1, 7, 30, 90, 365];
const LOCAL = "'-3 hours'"; // horário de Brasília

const top = (column, type = "visit") =>
  `SELECT ${column} AS name, COUNT(*) AS total FROM events
   WHERE type = '${type}' AND ts >= datetime('now', ?1) GROUP BY name ORDER BY total DESC LIMIT 10`;

const SOURCE = "COALESCE(utm_source, referrer, 'direto')";
const TABLES = [
  ["Origem", top(SOURCE)],
  ["Campanhas (UTM)", top("utm_source || ' / ' || COALESCE(utm_campaign, '—')").replace("GROUP BY", "AND utm_source IS NOT NULL GROUP BY")],
  ["Cliques", top("target", "click")],
  ["Cliques por origem", top(`target || ' ← ' || ${SOURCE}`, "click")],
  ["Páginas", top("path")],
  ["Cidades", top("COALESCE(city || ', ', '') || COALESCE(country, '—')")],
  ["Aparelhos", top("device || ' · ' || os")],
  ["Navegadores", top("browser")],
];

const bars = (rows) => {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return rows.length
    ? rows.map((r) => `<div class="bar" style="--w:${(r.total / max) * 100}%"><span>${esc(r.name)}</span><b>${r.total}</b></div>`).join("")
    : `<p class="empty">Sem dados no período</p>`;
};

export async function panel(url, env) {
  const asked = Number(url.searchParams.get("dias"));
  const days = PERIODS.includes(asked) ? asked : 30;
  const since = `-${days} days`;
  const query = (sql) => env.DB.prepare(sql).bind(since);
  const [totals, daily, recent, ...tables] = (
    await env.DB.batch([
      query(`SELECT COUNT(*) FILTER (WHERE type = 'visit') AS visits, COUNT(*) FILTER (WHERE type = 'click') AS clicks,
             COUNT(DISTINCT ip) AS ips FROM events WHERE ts >= datetime('now', ?1)`),
      query(`SELECT strftime('%d/%m/%Y', ts, ${LOCAL}) AS name, COUNT(*) AS total FROM events
             WHERE type = 'visit' AND ts >= datetime('now', ?1) GROUP BY name ORDER BY MAX(ts) DESC LIMIT 31`),
      query(`SELECT *, strftime('%d/%m %H:%M', ts, ${LOCAL}) AS at, ${SOURCE} AS source FROM events
             WHERE ts >= datetime('now', ?1) ORDER BY id DESC LIMIT 100`),
      ...TABLES.map(([, sql]) => query(sql)),
    ])
  ).map((r) => r.results);

  const { visits, clicks, ips } = totals[0];
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="robots" content="noindex"><title>Métricas do site</title><style>
:root{color-scheme:dark}body{margin:0 auto;max-width:1100px;padding:24px;background:#232425;color:#a9a9b3;font:15px/1.5 system-ui,sans-serif}
h1{font-size:24px}h2{font-size:15px;margin:0 0 10px}h1,h2,b{color:#e6e6ea}a{color:inherit;margin-right:12px}a.on{color:#fe5186}
.cards,.grid{display:grid;gap:16px;margin:20px 0;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
section{background:#2b2c2e;border-radius:8px;padding:16px;min-width:0}.num{font-size:32px;color:#e6e6ea}
.bar{display:flex;justify-content:space-between;gap:8px;padding:3px 8px;margin:3px 0;border-radius:4px;background:linear-gradient(90deg,#fe518640 var(--w),transparent 0)}
.bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #3b3d42;white-space:nowrap}.empty{margin:0;opacity:.6}</style>
<h1>Métricas do site</h1>
<nav>${PERIODS.map((d) => `<a href="?dias=${d}"${d === days ? ' class="on"' : ""}>${d === 1 ? "24 h" : `${d} dias`}</a>`).join("")}</nav>
<div class="cards"><section>Páginas vistas<div class="num">${visits}</div></section><section>Cliques<div class="num">${clicks}</div></section>
<section>IPs diferentes<div class="num">${ips}</div><small>IPs são apagados após ${esc(env.IP_RETENTION_DAYS)} dias</small></section></div>
<div class="grid"><section><h2>Páginas vistas por dia</h2>${bars(daily)}</section>
${TABLES.map(([title], i) => `<section><h2>${title}</h2>${bars(tables[i])}</section>`).join("")}</div>
<section><h2>Últimos 100 acessos</h2><div class="scroll"><table><tr><th>Quando<th>Evento<th>Página<th>Origem<th>Campanha<th>IP<th>Local<th>Operadora<th>Aparelho</tr>
${recent
  .map(
    (r) => `<tr>${[
      r.at,
      r.type === "click" ? `clique: ${r.target}` : "visita",
      r.path,
      r.source,
      r.utm_campaign,
      r.ip,
      [r.city, r.country].filter(Boolean).join(", ") || null,
      r.isp,
      `${r.browser} · ${r.os}`,
    ]
      .map((v) => `<td>${esc(v)}`)
      .join("")}</tr>`,
  )
  .join("")}</table></div></section></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });
}
