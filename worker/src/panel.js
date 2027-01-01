import { BOT } from "./bots.js";
import { esc, page } from "./page.js";

const PERIODS = [1, 7, 30, 90, 365];
const LOCAL = "'-3 hours'"; // horário de Brasília
const WHERE = `ts >= datetime('now', ?1) AND (?2 = 1 OR NOT ${BOT})`;
const SOURCE = "COALESCE(utm_source, ad_click, referrer, 'direto')";
const SCROLL = "CASE WHEN scroll >= 100 THEN '100%' WHEN scroll >= 75 THEN '75 a 99%' WHEN scroll >= 50 THEN '50 a 74%' ELSE 'menos de 50%' END";

const top = (name, { type = "visit", and = "1", value = "COUNT(*)" } = {}) =>
  `SELECT ${name} AS name, ${value} AS total FROM events
   WHERE type = '${type}' AND ${WHERE} AND ${and} GROUP BY name ORDER BY total DESC LIMIT 10`;
// Primeira (MIN) ou última (MAX) página de cada visita.
const edge = (pick) =>
  `SELECT name, COUNT(*) AS total FROM (SELECT path AS name, ${pick}(id) FROM events
   WHERE type = 'visit' AND session IS NOT NULL AND ${WHERE} GROUP BY session) GROUP BY name ORDER BY total DESC LIMIT 10`;
const visits = { value: "COUNT(DISTINCT session)", and: "session IS NOT NULL" };

const TABLES = [
  ["Visitas por origem", top(SOURCE, visits)],
  ["Campanhas (UTM)", top("utm_source || ' / ' || COALESCE(utm_campaign, '—') || COALESCE(' / ' || utm_content, '')", { ...visits, and: "utm_source IS NOT NULL" })],
  ["Páginas de origem", top("referrer_url", { and: "referrer_url IS NOT NULL" })],
  ["Cliques", top("target", { type: "click" })],
  ["Cliques por origem", top(`target || ' ← ' || ${SOURCE}`, { type: "click" })],
  ["Páginas vistas", top("path")],
  ["Tempo médio por página (s)", top("path", { value: "ROUND(AVG(seconds))", and: "seconds IS NOT NULL" })],
  ["Até onde rolaram", top(SCROLL, { and: "scroll IS NOT NULL" })],
  ["Entraram por", edge("MIN")],
  ["Saíram por", edge("MAX")],
  ["Novos e recorrentes", top("CASE WHEN visit_number > 1 THEN 'recorrente' ELSE 'novo' END", { value: "COUNT(DISTINCT visitor)", and: "visitor IS NOT NULL" })],
  ["Cidades", top("COALESCE(city || ', ', '') || COALESCE(country, '—')")],
  ["Idiomas", top("language", { and: "language IS NOT NULL" })],
  ["Fusos horários", top("timezone", { and: "timezone IS NOT NULL" })],
  ["Aparelhos", top("device || ' · ' || COALESCE(model, os)")],
  ["Sistemas", top("os || COALESCE(' ' || os_version, '')")],
  ["Navegadores", top("browser")],
  ["Telas", top("screen", { and: "screen IS NOT NULL" })],
  ["Tema", top("CASE theme WHEN 'dark' THEN 'escuro' ELSE 'claro' END", { and: "theme IS NOT NULL" })],
  ["Carregamento médio (ms)", top("path", { value: "ROUND(AVG(load_ms))", and: "load_ms IS NOT NULL" })],
  ["Erros de JavaScript", top("error", { and: "error IS NOT NULL" })],
];

const bars = (rows) => {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return rows.length
    ? rows.map((r) => `<div class="bar" style="--w:${(r.total / max) * 100}%"><span title="${esc(r.name)}">${esc(r.name)}</span><b>${r.total}</b></div>`).join("")
    : `<p class="empty">Sem dados no período</p>`;
};
const table = (head, rows) =>
  `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}`).join("")}</tr>${rows
    .map((row) => `<tr>${row.map((v) => `<td>${esc(v)}`).join("")}</tr>`)
    .join("")}</table></div>`;
const place = (r) => [r.city, r.country].filter(Boolean).join(", ") || null;
const card = (title, value, note = "") => `<section>${title}<div class="num">${value}</div><small>${note}</small></section>`;

export async function panel(url, env) {
  const asked = Number(url.searchParams.get("dias"));
  const days = PERIODS.includes(asked) ? asked : 30;
  const bots = url.searchParams.get("robos") === "1" ? 1 : 0;
  const query = (sql) => env.DB.prepare(sql).bind(`-${days} days`, bots);
  const [totals, hidden, daily, journeys, recent, ...tables] = (
    await env.DB.batch([
      query(`SELECT COUNT(DISTINCT session) AS visits, COUNT(*) FILTER (WHERE type = 'visit') AS views,
             COUNT(*) FILTER (WHERE type = 'click') AS clicks, COUNT(DISTINCT visitor) AS visitors, COUNT(DISTINCT ip) AS ips
             FROM events WHERE ${WHERE}`),
      query(`SELECT COUNT(*) AS total FROM events WHERE ts >= datetime('now', ?1) AND ?2 = ?2 AND ${BOT}`),
      query(`SELECT strftime('%d/%m/%Y', ts, ${LOCAL}) AS name, COUNT(*) AS total FROM events
             WHERE type = 'visit' AND ${WHERE} GROUP BY name ORDER BY MAX(ts) DESC LIMIT 31`),
      query(`SELECT strftime('%d/%m %H:%M', MIN(ts), ${LOCAL}) AS at, MAX(${SOURCE}) AS source, MAX(visit_number) AS visit_number,
             GROUP_CONCAT(CASE type WHEN 'click' THEN 'clique: ' || target ELSE path END, ' → ' ORDER BY id) AS steps,
             SUM(seconds) AS seconds, MAX(city) AS city, MAX(country) AS country, MAX(device) AS device
             FROM events WHERE session IS NOT NULL AND ${WHERE} GROUP BY session ORDER BY MAX(id) DESC LIMIT 30`),
      query(`SELECT *, strftime('%d/%m %H:%M', ts, ${LOCAL}) AS at, ${SOURCE} AS source, ${BOT} AS bot FROM events
             WHERE ${WHERE} ORDER BY id DESC LIMIT 100`),
      ...TABLES.map(([, sql]) => query(sql)),
    ])
  ).map((r) => r.results);

  const t = totals[0];
  const link = (d, b, label, on) => `<a href="?dias=${d}${b ? "&robos=1" : ""}"${on ? ' class="on"' : ""}>${label}</a>`;
  return page(
    "Métricas do site",
    `<nav>${PERIODS.map((d) => link(d, bots, d === 1 ? "24 h" : `${d} dias`, d === days)).join("")}<a href="/painel/jornada">Jornadas</a><a href="/painel/raw">Dados brutos</a></nav>
<p>${hidden[0].total} eventos de possíveis robôs ${bots ? "incluídos" : "escondidos"}. ${link(days, !bots, bots ? "Esconder" : "Mostrar")}</p>
<div class="cards">${card("Visitas", t.visits, `${t.views} páginas vistas`)}${card("Visitantes", t.visitors, "navegadores diferentes")}
${card("Cliques", t.clicks)}${card("IPs diferentes", t.ips, `IPs são apagados após ${esc(env.IP_RETENTION_DAYS)} dias`)}</div>
<section><h2>Caminho das últimas 30 visitas</h2>${table(
      ["Quando", "Caminho", "Tempo", "Origem", "Visita nº", "Local", "Aparelho"],
      journeys.map((r) => [r.at, r.steps, r.seconds == null ? null : `${r.seconds} s`, r.source, r.visit_number, place(r), r.device]),
    )}</section>
<div class="grid"><section><h2>Páginas vistas por dia</h2>${bars(daily)}</section>
${TABLES.map(([title], i) => `<section><h2>${title}</h2>${bars(tables[i])}</section>`).join("")}</div>
<section><h2>Últimos 100 eventos</h2>${table(
      ["Quando", "Evento", "Página", "Origem", "Campanha", "IP", "Local", "Operadora", "Aparelho", "Robô?"],
      recent.map((r) => [
        r.at,
        r.type === "click" ? `clique: ${r.target}` : "página",
        r.path,
        r.source,
        r.utm_campaign,
        r.ip,
        place(r),
        r.isp,
        `${r.browser} · ${r.model ?? r.os}`,
        r.bot ? "provável" : null,
      ]),
    )}</section>`,
  );
}
