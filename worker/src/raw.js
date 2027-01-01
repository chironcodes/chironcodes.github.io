import { BOT } from "./bots.js";
import { fail, filterForm, optionQueries, readFilters, WHERE } from "./filters.js";
import { esc, page } from "./page.js";

const MAX_ROWS = 10000; // por arquivo, para caber nos limites do plano gratuito
const PREVIEW = 50;
const COLUMNS = ["id", "ts_utc", "ts_brasilia", "type", "path", "target", "suspected_bot", "session", "visitor", "visit_number",
  "seconds", "scroll", "utm_source", "utm_medium", "utm_campaign", "utm_content", "ad_click", "referrer", "referrer_url",
  "ip", "asn", "isp", "country", "region", "city", "postal_code", "latitude", "longitude", "lat_long", "timezone", "language",
  "device", "model", "os", "os_version", "browser", "browser_version", "screen", "theme", "load_ms", "error", "view"];
const SELECT = COLUMNS.map((c) => ({ ts_utc: "ts AS ts_utc", ts_brasilia: "datetime(ts, '-3 hours') AS ts_brasilia", suspected_bot: `${BOT} AS suspected_bot`, lat_long: "latitude || ',' || longitude AS lat_long" })[c] ?? c);

export function csvCell(value) {
  if (value == null) return "";
  let s = String(value);
  if (/^-?[\d.]+,-?[\d.]+$/.test(s)) return `"${s}"`; // lat_long pode começar com "-"
  // Texto enviado por visitantes não pode virar fórmula ao abrir no Excel.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export async function raw(url, env) {
  const filter = readFilters(url);
  if (filter.error) return fail(filter.error);
  const { from, to } = filter;
  const format = url.searchParams.get("formato");
  if (format && !["csv", "json"].includes(format)) return fail("Formato inválido. Use csv ou json.");

  const query = (sql) => env.DB.prepare(sql).bind(...filter.values);
  const [count, data, ...options] = await env.DB.batch([
    query(`SELECT COUNT(*) AS total FROM events ${WHERE}`),
    query(`SELECT ${SELECT} FROM events ${WHERE} ORDER BY id ${format ? "" : "DESC"} LIMIT ${format ? MAX_ROWS : PREVIEW}`),
    ...optionQueries(env, filter),
  ]);
  const total = count.results[0].total;
  const rows = data.results;

  if (format) {
    if (total > MAX_ROWS) return fail(`São ${total} registros, acima do limite de ${MAX_ROWS} por arquivo. Escolha um período menor.`, 413);
    const csv = () => "\uFEFF" + [COLUMNS, ...rows.map((r) => COLUMNS.map((c) => r[c]))].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
    return new Response(format === "csv" ? csv() : JSON.stringify(rows, null, 1), {
      headers: {
        "Content-Type": `${format === "csv" ? "text/csv" : "application/json"}; charset=utf-8`,
        "Content-Disposition": `attachment; filename="metricas_${from}_${to}.${format}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const link = (f) => `<a href="?${esc(filter.params)}&#38;formato=${f}">Baixar ${f.toUpperCase()}</a>`;
  const download = !total
    ? "Nada para baixar."
    : total > MAX_ROWS
      ? `Acima do limite de ${MAX_ROWS} registros por arquivo. Escolha um período menor.`
      : link("csv") + link("json");
  return page(
    "Dados brutos",
    `<nav><a href="/painel">← Métricas</a></nav>
${filterForm(filter, options)}
<section><b>${total}</b> registros com esses filtros<br>${download}</section>
<section><h2>Prévia: ${rows.length} mais recentes</h2><div class="scroll"><table><tr>${COLUMNS.map((c) => `<th>${c}`).join("")}</tr>
${rows.map((r) => `<tr>${COLUMNS.map((c) => `<td>${esc(r[c])}`).join("")}</tr>`).join("")}</table></div></section>`,
  );
}
