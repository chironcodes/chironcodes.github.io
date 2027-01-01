import { BOT } from "./bots.js";
import { esc, page } from "./page.js";

const MAX_ROWS = 10000; // por arquivo, para caber nos limites do plano gratuito
const PREVIEW = 50;
const COLUMNS = ["id", "ts_utc", "ts_brasilia", "type", "path", "target", "suspected_bot", "session", "visitor", "visit_number",
  "seconds", "scroll", "utm_source", "utm_medium", "utm_campaign", "utm_content", "ad_click", "referrer", "referrer_url",
  "ip", "asn", "isp", "country", "region", "city", "postal_code", "latitude", "longitude", "lat_long", "timezone", "language",
  "device", "model", "os", "os_version", "browser", "browser_version", "screen", "theme", "load_ms", "error", "view"];
const SELECT = COLUMNS.map((c) => ({ ts_utc: "ts AS ts_utc", ts_brasilia: "datetime(ts, '-3 hours') AS ts_brasilia", suspected_bot: `${BOT} AS suspected_bot`, lat_long: "latitude || ',' || longitude AS lat_long" })[c] ?? c);
// As datas do filtro são dias de Brasília; o banco guarda UTC.
const PERIOD = "ts >= datetime(?1, '+3 hours') AND ts < datetime(?2, '+1 day', '+3 hours')";
const EMPTY = "(vazio)";
// Filtros com lista de opções; o nome é o da coluna e o do parâmetro no endereço.
const FILTERS = { os: "Sistema", device: "Aparelho", country: "País" };
const WHERE = `WHERE ${PERIOD} AND (?3 = '' OR ${BOT} = CAST(?3 AS INTEGER))
  ${Object.keys(FILTERS).map((c, i) => `AND (?${i + 4} = '' OR COALESCE(${c}, '${EMPTY}') = ?${i + 4})`).join(" ")}`;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") && new Date(`${v}T00:00Z`).toJSON()?.startsWith(v) === true;
const today = (offset = 0) => new Date(Date.now() - 3 * 36e5 + offset * 864e5).toISOString().slice(0, 10);

export function csvCell(value) {
  if (value == null) return "";
  let s = String(value);
  if (/^-?[\d.]+,-?[\d.]+$/.test(s)) return `"${s}"`; // lat_long pode começar com "-"
  // Texto enviado por visitantes não pode virar fórmula ao abrir no Excel.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

const fail = (message, status) => new Response(message, { status, headers: { "Cache-Control": "no-store" } });

export async function raw(url, env) {
  const from = url.searchParams.get("de") ?? today(-29);
  const to = url.searchParams.get("ate") ?? today();
  const format = url.searchParams.get("formato");
  if (!isDate(from) || !isDate(to) || from > to) return fail("Período inválido. Use datas AAAA-MM-DD, com a inicial antes da final.", 400);
  if (format && !["csv", "json"].includes(format)) return fail("Formato inválido. Use csv ou json.", 400);

  const bot = url.searchParams.get("suspected_bot") ?? "";
  if (!["", "0", "1"].includes(bot)) return fail("suspected_bot deve ser 0 ou 1.", 400);
  const chosen = Object.keys(FILTERS).map((c) => url.searchParams.get(c) ?? "");

  const query = (sql) => env.DB.prepare(sql).bind(from, to, bot, ...chosen);
  const [count, data, ...options] = await env.DB.batch([
    query(`SELECT COUNT(*) AS total FROM events ${WHERE}`),
    query(`SELECT ${SELECT} FROM events ${WHERE} ORDER BY id ${format ? "" : "DESC"} LIMIT ${format ? MAX_ROWS : PREVIEW}`),
    ...Object.keys(FILTERS).map((c) =>
      env.DB.prepare(`SELECT DISTINCT COALESCE(${c}, '${EMPTY}') AS v FROM events WHERE ${PERIOD} ORDER BY v`).bind(from, to),
    ),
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

  const filters = { suspected_bot: bot, ...Object.fromEntries(Object.keys(FILTERS).map((c, i) => [c, chosen[i]])) };
  const params = new URLSearchParams({ de: from, ate: to, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
  const select = (name, label, items) =>
    `<label>${label} <select name="${name}">${[["", "Todos"], ...items]
      .map(([v, text]) => `<option value="${esc(v)}"${v === filters[name] ? " selected" : ""}>${esc(text)}</option>`)
      .join("")}</select></label>`;
  const selects = [
    select("suspected_bot", "Robô", [["0", "Não"], ["1", "Provável"]]),
    ...Object.entries(FILTERS).map(([c, label], i) =>
      select(c, label, [...new Set([...options[i].results.map((r) => r.v), chosen[i]])].filter(Boolean).map((v) => [v, v])),
    ),
  ].join("");
  const link = (f) => `<a href="?${esc(params)}&#38;formato=${f}">Baixar ${f.toUpperCase()}</a>`;
  const download = !total
    ? "Nada para baixar."
    : total > MAX_ROWS
      ? `Acima do limite de ${MAX_ROWS} registros por arquivo. Escolha um período menor.`
      : link("csv") + link("json");
  return page(
    "Dados brutos",
    `<nav><a href="/painel">← Métricas</a></nav>
<section><form><label>De <input type="date" name="de" value="${from}" required></label>
<label>Até <input type="date" name="ate" value="${to}" required></label>${selects}<button>Filtrar</button></form></section>
<section><b>${total}</b> registros com esses filtros<br>${download}</section>
<section><h2>Prévia: ${rows.length} mais recentes</h2><div class="scroll"><table><tr>${COLUMNS.map((c) => `<th>${c}`).join("")}</tr>
${rows.map((r) => `<tr>${COLUMNS.map((c) => `<td>${esc(r[c])}`).join("")}</tr>`).join("")}</table></div></section>`,
  );
}
