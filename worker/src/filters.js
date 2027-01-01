// Filtros usados em /painel/raw e /painel/jornada.
import { BOT } from "./bots.js";
import { esc } from "./page.js";

// As datas do filtro são dias de Brasília; o banco guarda UTC.
const PERIOD = "ts >= datetime(?1, '+3 hours') AND ts < datetime(?2, '+1 day', '+3 hours')";
const EMPTY = "(vazio)";
// Filtros com lista de opções; o nome é o da coluna e o do parâmetro no endereço.
const FILTERS = { os: "Sistema", device: "Aparelho", country: "País" };
export const WHERE = `WHERE ${PERIOD} AND (?3 = '' OR ${BOT} = CAST(?3 AS INTEGER))
  ${Object.keys(FILTERS).map((c, i) => `AND (?${i + 4} = '' OR COALESCE(${c}, '${EMPTY}') = ?${i + 4})`).join(" ")}`;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") && new Date(`${v}T00:00Z`).toJSON()?.startsWith(v) === true;
const today = (offset = 0) => new Date(Date.now() - 3 * 36e5 + offset * 864e5).toISOString().slice(0, 10);

export const fail = (message, status = 400) => new Response(message, { status, headers: { "Cache-Control": "no-store" } });

export function readFilters(url, { bot: defaultBot = "" } = {}) {
  const get = (name, fallback = "") => url.searchParams.get(name) ?? fallback;
  const from = get("de", today(-29));
  const to = get("ate", today());
  const bot = get("suspected_bot", defaultBot);
  if (!isDate(from) || !isDate(to) || from > to) return { error: "Período inválido. Use datas AAAA-MM-DD, com a inicial antes da final." };
  if (!["", "0", "1"].includes(bot)) return { error: "suspected_bot deve ser 0 ou 1." };
  const chosen = { suspected_bot: bot, ...Object.fromEntries(Object.keys(FILTERS).map((c) => [c, get(c)])) };
  return { from, to, chosen, values: [from, to, ...Object.values(chosen)], params: new URLSearchParams({ de: from, ate: to, ...chosen }) };
}

export const optionQueries = (env, { from, to }) =>
  Object.keys(FILTERS).map((c) =>
    env.DB.prepare(`SELECT DISTINCT COALESCE(${c}, '${EMPTY}') AS v FROM events WHERE ${PERIOD} ORDER BY v`).bind(from, to),
  );

export function filterForm({ from, to, chosen }, options) {
  const select = (name, label, items) =>
    `<label>${label} <select name="${name}">${[["", "Todos"], ...items]
      .map(([v, text]) => `<option value="${esc(v)}"${v === chosen[name] ? " selected" : ""}>${esc(text)}</option>`)
      .join("")}</select></label>`;
  return `<section><form><label>De <input type="date" name="de" value="${from}" required></label>
<label>Até <input type="date" name="ate" value="${to}" required></label>${select("suspected_bot", "Robô", [["0", "Não"], ["1", "Provável"]])}
${Object.entries(FILTERS)
  .map(([c, label], i) => select(c, label, [...new Set([...options[i].results.map((r) => r.v), chosen[c]])].filter(Boolean).map((v) => [v, v])))
  .join("")}<button>Filtrar</button></form></section>`;
}
