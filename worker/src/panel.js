import { esc, page } from "./page.js";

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
  return page(
    "Métricas do site",
    `<nav>${PERIODS.map((d) => `<a href="?dias=${d}"${d === days ? ' class="on"' : ""}>${d === 1 ? "24 h" : `${d} dias`}</a>`).join("")}<a href="/painel/raw">Dados brutos</a></nav>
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
  .join("")}</table></div></section>`,
  );
}
